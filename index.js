import express from "express";
import { ethers } from "ethers";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

// Conexión con Ganache
const provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

// ABI mínima para ERC20
const abi = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",

  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 value) returns (bool)",

  "event Transfer(address indexed from, address indexed to, uint256 value)",
];

const contract = new ethers.Contract(process.env.CONTRACT_ADDRESS, abi, wallet);

/**
 * 1️⃣ Balance USDT
 */
app.get("/balance/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const balanceRaw = await contract.balanceOf(address);
    const decimals = await contract.decimals();
    const balance = ethers.formatUnits(balanceRaw, decimals); // ¡decimales correctos!

    res.json({ address, balance, symbol: "USDT" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 2️⃣ Balance ETH nativo
 */
app.get("/balance-native/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const balanceWei = await provider.getBalance(address);
    const balanceEth = ethers.formatEther(balanceWei);

    res.json({ address, balance: balanceEth, symbol: "ETH" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 3️⃣ Transferir USDT
 * Body: { "to": "0x...", "amount": "50" }
 */
app.post("/transfer", async (req, res) => {
  try {
    const { to, amount } = req.body;
    if (!to || !amount)
      return res.status(400).json({ error: "Debes enviar 'to' y 'amount'" });

    const decimals = await contract.decimals();
    const amountBigInt = ethers.parseUnits(amount.toString(), decimals);

    const tx = await contract.transfer(to, amountBigInt);
    await tx.wait();

    res.json({ to, amount, txHash: tx.hash });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 4️⃣ Transferir ETH
 * Body: { "to": "0x...", "amount": "0.1" }
 */
app.post("/transfer-eth", async (req, res) => {
  try {
    const { to, amount } = req.body;
    if (!to || !amount)
      return res.status(400).json({ error: "Debes enviar 'to' y 'amount'" });

    const tx = await wallet.sendTransaction({
      to,
      value: ethers.parseEther(amount.toString()),
    });

    await tx.wait();

    res.json({ to, amount, txHash: tx.hash });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
/**
 * 5️⃣ Obtener información de una transacción
 * GET /tx/:hash
 */
app.get("/tx/:hash", async (req, res) => {
  try {
    const { hash } = req.params;

    // Información básica de la transacción
    const tx = await provider.getTransaction(hash);
    if (!tx)
      return res.status(404).json({ error: "Transacción no encontrada" });

    // Recibo (solo existe si la tx ya fue minada)
    const receipt = await provider.getTransactionReceipt(hash);

    res.json({
      hash,
      from: tx.from,
      to: tx.to,
      value: tx.value ? ethers.formatEther(tx.value) : null,
      nonce: tx.nonce,
      gasPrice: tx.gasPrice ? tx.gasPrice.toString() : null,
      data: tx.data,
      blockNumber: tx.blockNumber,
      mined: receipt ? true : false,
      status: receipt
        ? receipt.status === 1
          ? "success"
          : "failed"
        : "pending",
      receipt,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
/**
 * 6️⃣ Obtener información de una transacción USDT (ERC20)
 * GET /tx-usdt/:hash
 */
app.get("/tx-usdt/:hash", async (req, res) => {
  try {
    const { hash } = req.params;

    const tx = await provider.getTransaction(hash);
    if (!tx)
      return res.status(404).json({ error: "Transacción no encontrada" });

    const receipt = await provider.getTransactionReceipt(hash);
    if (!receipt) {
      return res.json({
        hash,
        status: "pending",
        message: "La transacción aún no ha sido minada",
      });
    }

    const decimals = await contract.decimals();

    const transferEvent = receipt.logs
      .map((log) => {
        try {
          return contract.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((event) => event && event.name === "Transfer");

    if (!transferEvent) {
      return res.json({
        hash,
        status: receipt.status === 1 ? "success" : "failed",
        message: "La transacción no corresponde a un Transfer USDT",
      });
    }

    const { from, to, value } = transferEvent.args;

    res.json({
      hash,
      status: receipt.status === 1 ? "success" : "failed",
      from,
      to,
      amount: ethers.formatUnits(value, decimals), // ← ya no es BigInt
      symbol: "USDT",
      blockNumber: receipt.blockNumber?.toString(), // ← BigInt convertido
      gasUsed: receipt.gasUsed?.toString(), // ← BigInt convertido
      rawValue: value.toString(), // ← BigInt seguro
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
/**
 * 6️⃣ Obtener historial de transacciones de USDT (ERC20) de una dirección
 * GET /txs/:addres
 * */
app.get("/txs/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const filter = contract.filters.Transfer(address, null); // desde address
    const filterTo = contract.filters.Transfer(null, address); // hacia address

    const sent = await contract.queryFilter(filter, 0, "latest");
    const received = await contract.queryFilter(filterTo, 0, "latest");

    const txs = [...sent, ...received].map((event) => ({
      from: event.args.from,
      to: event.args.to,
      value: ethers.formatUnits(event.args.value, 6), // si es USDT mock, decimals 6
      txHash: event.transactionHash,
      blockNumber: event.blockNumber,
    }));

    res.json({ address, txs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
/**
 * 7 Historial de transacciones ETH nativas
 */
app.get("/txs-native/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const currentBlock = await provider.getBlockNumber();
    const txs = [];

    for (let i = 0; i <= currentBlock; i++) {
      const block = await provider.getBlock(i); // solo meta info
      for (const txHash of block.transactions) {
        const tx = await provider.getTransaction(txHash);
        if (
          tx.from?.toLowerCase() === address.toLowerCase() ||
          tx.to?.toLowerCase() === address.toLowerCase()
        ) {
          txs.push({
            hash: tx.hash,
            from: tx.from,
            to: tx.to,
            value: ethers.formatEther(tx.value),
            blockNumber: tx.blockNumber,
          });
        }
      }
    }

    res.json({ address, txs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 8 Historial de todas transacciones
 */
app.get("/all-txs/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const allTxs = [];

    const currentBlock = await provider.getBlockNumber();

    // 1️⃣ ETH nativo
    for (let i = 0; i <= currentBlock; i++) {
      const block = await provider.getBlock(i);
      for (const txHash of block.transactions) {
        const tx = await provider.getTransaction(txHash);
        if (
          tx.from?.toLowerCase() === address.toLowerCase() ||
          tx.to?.toLowerCase() === address.toLowerCase()
        ) {
          allTxs.push({
            type: "ETH",
            hash: tx.hash,
            from: tx.from,
            to: tx.to,
            value: ethers.formatEther(tx.value),
            blockNumber: tx.blockNumber,
          });
        }
      }
    }

    // 2️⃣ Token ERC20
    const filterFrom = contract.filters.Transfer(address, null);
    const filterTo = contract.filters.Transfer(null, address);

    const sent = await contract.queryFilter(filterFrom, 0, "latest");
    const received = await contract.queryFilter(filterTo, 0, "latest");

    const decimals = await contract.decimals();

    const tokenEvents = [...sent, ...received].map((event) => ({
      type: "USDT",
      from: event.args.from,
      to: event.args.to,
      value: ethers.formatUnits(event.args.value, decimals),
      txHash: event.transactionHash,
      blockNumber: event.blockNumber,
    }));

    allTxs.push(...tokenEvents);

    // Ordenar por bloque
    allTxs.sort((a, b) => a.blockNumber - b.blockNumber);

    res.json({
      address,
      transactions: allTxs,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 6️⃣ Validar Direccion ETH
 * GET /validate/:address
 * */
app.get("/validate/:address", (req, res) => {
  try {
    const { address } = req.params;
    const isValid = ethers.isAddress(address);
    res.json({ address, isValid });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/network-info", async (req, res) => {
  try {
    const network = await provider.getNetwork();
    const blockNumber = await provider.getBlockNumber();
    const latestBlock = await provider.getBlock(blockNumber);

    res.json({
      chainId: network.chainId.toString(),         // BigInt a string
      networkName: network.name,
      latestBlockNumber: blockNumber.toString(),  // BigInt a string
      latestBlockHash: latestBlock.hash,
      timestamp: latestBlock.timestamp,
      miner: latestBlock.miner,
      difficulty: latestBlock.difficulty?.toString(),
      gasLimit: latestBlock.gasLimit.toString(),
      gasUsed: latestBlock.gasUsed.toString(),
      transactionsInBlock: latestBlock.transactions.length,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// Iniciar servidor
const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`API corriendo en http://localhost:${port}`);
});
