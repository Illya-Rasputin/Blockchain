import { BrowserProvider, Contract, formatEther, parseEther } from 'ethers'
import { useCallback, useEffect, useState } from 'react'
import './App.css'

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

function App() {
  const [contractAddress, setContractAddress] = useState(
    import.meta.env.VITE_CONTRACT_ADDRESS ?? '0x6bf82a96e9A8f6a3c3b46d3A6eA0F52dA9706dA2',
  )
  const [account, setAccount] = useState('')
  const [contract, setContract] = useState<Contract>()
  const [manager, setManager] = useState('')
  const [winner, setWinner] = useState(ZERO_ADDRESS)
  const [balance, setBalance] = useState(0n)
  const [status, setStatus] = useState('')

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
      await refresh(lotteryContract)
      setContract(lotteryContract)
      setAccount(connectedAccount)
      setStatus('Connected.')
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
      await refresh(nextContract)
      setAccount(nextAccount)
      setContract(nextContract)
      setStatus('Wallet account updated.')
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
          setStatus('Wallet disconnected.')
          return
        }

        try {
          const provider = new BrowserProvider(ethereum)
          const signer = await provider.getSigner(nextAccount)
          const nextContract = new Contract(contractAddress, LOTTERY_ABI, signer)
          await refresh(nextContract)
          setAccount(nextAccount)
          setContract(nextContract)
          setStatus('Wallet account updated.')
        } catch (error) {
          setStatus(error instanceof Error ? error.message : 'Could not switch account.')
        }
      })()
    }
    ethereum.on('accountsChanged', handleAccounts)
    return () => ethereum.removeListener?.('accountsChanged', handleAccounts)
  }, [contractAddress, refresh])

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

  return (
    <main>
      <h1>Lottery</h1>

      <label>
        Contract address
        <input
          value={contractAddress}
          onChange={(event) => setContractAddress(event.target.value.trim())}
          placeholder="0x..."
        />
      </label>
      <button onClick={connect}>Connect Wallet</button>
      {contract && <button onClick={changeAccount}>Change Account</button>}
      {account && <p>Account: {account}</p>}
      {status && <p>{status}</p>}

      {contract && (
        <section>
          <h2>Lottery status</h2>
          <p>Ticket price: 1 ETH</p>
          <p>Entries: {entryCount.toString()}</p>
          <p>Prize pool: {formatEther(balance)} ETH</p>
          {winner !== ZERO_ADDRESS && <p>Last winner: {winner}</p>}
          <button onClick={joinLottery}>Join Lottery (1 ETH)</button>
          {isManager && (
            <button onClick={drawWinner} disabled={entryCount === 0n}>
              Draw Winner
            </button>
          )}
        </section>
      )}
      <p>Lottery randomness is for demonstration only; do not use this contract for real prizes.</p>
    </main>
  )
}

export default App
