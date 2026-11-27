import { formatEther } from 'ethers'
import { useLottery } from './blockUtil'
import './App.css'

function App() {
  const {
    contractAddress,
    setContractAddress,
    account,
    accountName,
    contract,
    winner,
    winnerName,
    balance,
    status,
    entryCount,
    isManager,
    connect,
    changeAccount,
    joinLottery,
    drawWinner,
  } = useLottery()
  const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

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
      {account && <p>Account: {accountName}</p>}
      {status && <p>{status}</p>}

      {contract && (
        <section>
          <h2>Lottery status</h2>
          <p>Ticket price: 1 ETH</p>
          <p>Entries: {entryCount.toString()}</p>
          <p>Prize pool: {formatEther(balance)} ETH</p>
          {winner !== ZERO_ADDRESS && <p>Last winner: {winnerName}</p>}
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
