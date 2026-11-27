import { BrowserProvider, Contract, parseEther } from 'ethers'
import { useCallback, useEffect, useState } from 'react'

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
      on?: (event: string, listener: (...args: unknown[]) => void) => void
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
    }
  }
}

const LOTTERY_ABI = [
  'function manager() view returns (address)',
  'function winner() view returns (address)',
  'function members(uint256) view returns (address)',
  'function join() payable returns (bool)',
  'function getBalance() view returns (uint256)',
  'function getWinner() returns (address)',
]

const TICKET_PRICE = parseEther('1')
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

async function getGanacheAccounts(): Promise<string[]> {
  const response = await fetch('http://127.0.0.1:7545', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'eth_accounts',
      params: [],
      id: 1,
    }),
  })
  if (!response.ok) {
    throw new Error(`Ganache RPC returned HTTP ${response.status}.`)
  }

  const payload: unknown = await response.json()
  if (typeof payload !== 'object' || payload === null || !('result' in payload)) {
    throw new Error('Ganache returned an invalid accounts response.')
  }
  const result = payload.result
  if (!Array.isArray(result) || !result.every((address) => typeof address === 'string')) {
    throw new Error('Ganache returned an invalid accounts list.')
  }
  return result
}

export function useLottery() {
  const [contractAddress, setContractAddress] = useState(
    import.meta.env.VITE_CONTRACT_ADDRESS ?? '',
  )
  const [account, setAccount] = useState('')
  const [contract, setContract] = useState<Contract>()
  const [manager, setManager] = useState('')
  const [winner, setWinner] = useState(ZERO_ADDRESS)
  const [balance, setBalance] = useState(0n)
  const [status, setStatus] = useState('')
  const [ganacheAccounts, setGanacheAccounts] = useState<string[]>([])

  const refresh = useCallback(async (activeContract: Contract) => {
    const [activeManager, activeWinner, activeBalance] = await Promise.all([
      activeContract.manager(),
      activeContract.winner(),
      activeContract.getBalance(),
    ])
    setManager(activeManager)
    setWinner(activeWinner)
    setBalance(activeBalance)
  }, [])

  const refreshGanacheAccounts = useCallback(async () => {
    try {
      setGanacheAccounts(await getGanacheAccounts())
      return ''
    } catch (error) {
      setGanacheAccounts([])
      return error instanceof Error ? error.message : 'Could not load Ganache accounts.'
    }
  }, [])

  const connect = async () => {
    if (!window.ethereum) {
      setStatus('Install MetaMask.')
      return
    }
    if (!contractAddress) {
      setStatus('Enter the deployed lottery contract address.')
      return
    }

    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x539' }],
      }).catch(async (error: unknown) => {
        const switchError = error as { code?: number }
        if (switchError.code !== 4902) throw error

        await window.ethereum?.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: '0x539',
            chainName: 'Ganache',
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            rpcUrls: ['http://127.0.0.1:7545'],
          }],
        })
      })

      const provider = new BrowserProvider(window.ethereum)
      if (await provider.getCode(contractAddress) === '0x') {
        throw new Error('No contract found at this address on the selected network.')
      }

      await provider.send('eth_requestAccounts', [])
      const signer = await provider.getSigner()
      const connectedAccount = await signer.getAddress()
      const lotteryContract = new Contract(contractAddress, LOTTERY_ABI, signer)
      const accountNamesError = await refreshGanacheAccounts()
      await refresh(lotteryContract)
      setContract(lotteryContract)
      setAccount(connectedAccount)
      setStatus(accountNamesError
        ? `Connected, but could not load Ganache account names: ${accountNamesError}`
        : 'Connected.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not connect.')
    }
  }

  const changeAccount = async () => {
    if (!window.ethereum) {
      setStatus('Install MetaMask.')
      return
    }

    try {
      await window.ethereum.request({
        method: 'wallet_requestPermissions',
        params: [{ eth_accounts: {} }],
      })
      const accounts = await window.ethereum.request({ method: 'eth_accounts' })
      const nextAccount = Array.isArray(accounts) ? accounts[0] : undefined
      if (typeof nextAccount !== 'string') {
        throw new Error('MetaMask did not provide an account.')
      }

      const provider = new BrowserProvider(window.ethereum)
      const signer = await provider.getSigner(nextAccount)
      const nextContract = new Contract(contractAddress, LOTTERY_ABI, signer)
      const accountNamesError = await refreshGanacheAccounts()
      await refresh(nextContract)
      setAccount(nextAccount)
      setContract(nextContract)
      setStatus(accountNamesError
        ? `Wallet account updated, but could not load Ganache account names: ${accountNamesError}`
        : 'Wallet account updated.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not change account.')
    }
  }

  useEffect(() => {
    const ethereum = window.ethereum
    if (!ethereum?.on) return
    const handleAccounts = (...args: unknown[]) => {
      void (async () => {
        const accounts = args[0] as string[]
        const nextAccount = accounts[0] ?? ''
        if (!nextAccount) {
          setAccount('')
          setContract(undefined)
          setGanacheAccounts([])
          setStatus('Wallet disconnected.')
          return
        }

        try {
          const provider = new BrowserProvider(ethereum)
          const signer = await provider.getSigner(nextAccount)
          const nextContract = new Contract(contractAddress, LOTTERY_ABI, signer)
          const accountNamesError = await refreshGanacheAccounts()
          await refresh(nextContract)
          setAccount(nextAccount)
          setContract(nextContract)
          setStatus(accountNamesError
            ? `Wallet account updated, but could not load Ganache account names: ${accountNamesError}`
            : 'Wallet account updated.')
        } catch (error) {
          setStatus(error instanceof Error ? error.message : 'Could not switch account.')
        }
      })()
    }
    ethereum.on('accountsChanged', handleAccounts)
    return () => ethereum.removeListener?.('accountsChanged', handleAccounts)
  }, [contractAddress, refresh, refreshGanacheAccounts])

  const runTransaction = async (label: string, action: () => Promise<unknown>) => {
    try {
      setStatus(label)
      const transaction = await action()
      if (transaction && typeof transaction === 'object' && 'wait' in transaction) {
        await (transaction as { wait: () => Promise<unknown> }).wait()
      }
      if (contract) await refresh(contract)
      setStatus('Transaction confirmed.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Transaction failed.')
    }
  }

  const joinLottery = () =>
    runTransaction('Joining lottery...', () => {
      if (!contract) throw new Error('Connect your wallet first.')
      return contract.join({ value: TICKET_PRICE })
    })

  const drawWinner = () =>
    runTransaction('Drawing winner...', () => {
      if (!contract) throw new Error('Connect your wallet first.')
      if (balance < TICKET_PRICE) throw new Error('There are no lottery entries yet.')
      return contract.getWinner()
    })

  const isManager =
    account !== '' && manager !== '' && account.toLowerCase() === manager.toLowerCase()
  const entryCount = balance / TICKET_PRICE
  const getAccountName = (address: string) => {
    const index = ganacheAccounts.findIndex(
      (ganacheAccount) => ganacheAccount.toLowerCase() === address.toLowerCase(),
    )
    return index >= 0
      ? `Account ${index + 1}`
      : `Unknown account (${address.slice(0, 6)}...${address.slice(-4)})`
  }

  return {
    contractAddress,
    setContractAddress,
    account,
    accountName: account ? getAccountName(account) : '',
    contract,
    winner,
    winnerName: winner === ZERO_ADDRESS ? '' : getAccountName(winner),
    balance,
    status,
    entryCount,
    isManager,
    connect,
    changeAccount,
    joinLottery,
    drawWinner,
  }
}