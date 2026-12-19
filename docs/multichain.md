 ## All `multichain-cli` Equivalents for Your Backend Scripts

Below is a complete mapping of every RPC/CLI operation your `scripts/multichain.js` performs, translated into raw `multichain-cli` commands you can run inside the MultiChain container. This lets you skip the JS script entirely in Docker.

---

## 0. Base Command Pattern

Inside the MultiChain container, credentials are auto-loaded from `/root/.multichain/multichain.conf`, so you can omit `-rpcuser` / `-rpcpassword`:

```bash
multichain-cli omph_hiv_chain <command> [args]
```

If you ever need to pass them explicitly (e.g., from the backend container where the config file doesn't exist):

```bash
multichain-cli omph_hiv_chain \
  -rpcuser=multichainrpc \
  -rpcpassword=b475c86eb0656bdc80f17c0beb0b4ec046ee5acd573b \
  -rpcport=6821 \
  -rpchost=multichain-node \
  <command> [args]
```

Or via curl (pure HTTP, no binary needed):

```bash
curl -s -u multichainrpc:b475c86eb0656bdc80f17c0beb0b4ec046ee5acd573b \
  --data-binary '{"method":"<method>","params":[...],"id":1}' \
  -H 'content-type: text/plain' \
  http://multichain-node:6821/
```

---

## 1. Node / Chain Lifecycle

| JS script command | Equivalent `multichain-cli` | Notes |
|---|---|---|
| `npm run mc:init` | `multichain-util create omph_hiv_chain` | Only run once on a fresh data dir. In Docker, your entrypoint does this automatically. |
| `npm run mc:start` | *(none)* | `multichaind` is PID 1 in the container. Docker starts/stops it. |
| `npm run mc:stop` | `multichain-cli omph_hiv_chain stop` | Gracefully stops the daemon; Docker will restart it if `restart: unless-stopped`. |
| `npm run mc:restart` | `multichain-cli omph_hiv_chain stop` then Docker restart | Or from host: `docker compose restart multichain-node` |
| `npm run mc:status` | `multichain-cli omph_hiv_chain getinfo` and `getblockchaininfo` | See below. |
| `npm run mc:doctor` | `which multichaind multichain-cli multichain-util` | Plus `ls /root/.multichain` |
| `npm run mc:logs` | `tail -f /root/.multichain/omph_hiv_chain/debug.log` | Or Dokploy's built-in log viewer |

### Status details

```bash
# Full node info
multichain-cli omph_hiv_chain getinfo

# Blockchain-level info (chain params, protocol)
multichain-cli omph_hiv_chain getblockchaininfo

# Peer connections
multichain-cli omph_hiv_chain getpeerinfo

# Network totals
multichain-cli omph_hiv_chain getnetworkinfo
```

---

## Quick Reference Card

```bash
# ─── Status ────────────────────────────────────────
multichain-cli omph_hiv_chain getinfo
multichain-cli omph_hiv_chain getblockchaininfo
multichain-cli omph_hiv_chain getpeerinfo

# ─── Streams ───────────────────────────────────────
multichain-cli omph_hiv_chain liststreams
multichain-cli omph_hiv_chain liststreams "*" true
multichain-cli omph_hiv_chain create stream patient_audit false
multichain-cli omph_hiv_chain getstreaminfo patient_audit
multichain-cli omph_hiv_chain liststreamitems patient_audit false 5
multichain-cli omph_hiv_chain subscribe patient_audit
multichain-cli omph_hiv_chain unsubscribe patient_audit

# ─── Permissions ───────────────────────────────────
multichain-cli omph_hiv_chain getaddresses
multichain-cli omph_hiv_chain getnewaddress 
multichain-cli omph_hiv_chain grant <addr> "patient_audit.write,read"
multichain-cli omph_hiv_chain revoke <addr> "patient_audit.write"
multichain-cli omph_hiv_chain listpermissions <addr>

# ─── Data ──────────────────────────────────────────
multichain-cli omph_hiv_chain publish patient_audit key1 68656c6c6f
multichain-cli omph_hiv_chain liststreamkeyitems patient_audit key1 false 10
multichain-cli omph_hiv_chain getstreamitem patient_audit <txid> true

# ─── Admin ─────────────────────────────────────────
multichain-cli omph_hiv_chain stop
multichain-cli omph_hiv_chain pause mining
multichain-cli omph_hiv_chain resume mining
```
 





## Useful Curl Commands for Your Backend

Here is a full curl reference tuned to your actual chain (`omph_hiv_chain`, RPC on `multichain-node:6821`). Note that between your two calls, `blocks` went from 59 → 92 and `streams` went from 1 → 2, so the chain is actively mining and a second stream now exists. First thing to do: find out what those two streams are.

---

## Setup: Reusable Shell Variables

Paste this at the start of any backend shell session to avoid retyping:

```bash
export RPC="http://localhost:8572/"
export AUTH="multichainrpc:CF8cbXYr2ANiuvTJZGzLMz4bDaQhnHSktGyPpUDGwZek"
export CHAIN="omph_hiv_chain"
export STREAM="patient_audit"

# Shorthand function
mc() {
  curl -s -u "$AUTH" \
    --data-binary "{\"method\":\"$1\",\"params\":$2,\"id\":1}" \
    -H 'content-type: text/plain' "$RPC"
}
```

Then you can call things like:

```bash
mc getinfo '[]'
mc liststreams '["*", true]'
mc getstreaminfo '["patient_audit"]'
```

Or one-liner without variables:

```bash
curl -s -u multichainrpc:b475c86eb0656bdc80f17c0beb0b4ec046ee5acd573b \
  --data-binary '{"method":"getinfo","params":[],"id":1}' \
  -H 'content-type: text/plain' \
  http://multichain-node:6821/
```

---

## 1. Diagnostics / Status (start here)

### 1.1 `getinfo` — node summary

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getinfo","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Confirms RPC is up, shows `blocks`, `streams`, `connections`, `nodeaddress`. **Your go-to health check.**

### 1.2 `getblockchaininfo` — chain parameters

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getblockchaininfo","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Returns chain name, protocol, consensus params, target block time. Useful for verifying the correct chain.

### 1.3 `getnetworkinfo` — network state

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getnetworkinfo","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Connections, version, relay fee, local addresses.

### 1.4 `getpeerinfo` — connected peers

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getpeerinfo","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Critical for multi-node setups. If this is `[]` and you expect other nodes, the P2P connection is broken.

---

## 2. Streams — Discovery & Inspection

### 2.1 `liststreams` — see all streams

```bash
# All streams, non-verbose
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreams","params":["*", false],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# All streams, verbose
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreams","params":["*", true],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# Specific stream only
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreams","params":["patient_audit", true],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

**Do this first** — you currently have 2 streams and need to know their names.

### 2.2 `getstreaminfo` — detailed stream metadata

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getstreaminfo","params":["patient_audit"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Returns `open`, `subscribed`, `createtxid`, `streamref`, `publishers`, `keys`, `items`, `confirmed`, `blocks`. Essential to verify the stream is subscribed and open correctly.

### 2.3 `liststreamitems` — read stream contents

```bash
# Last 5 items, non-verbose
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreamitems","params":["patient_audit", false, 5],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# Last 20 items, verbose (includes publishers, txids, block info)
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreamitems","params":["patient_audit", true, 20],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# Paginated: skip 20, take 10
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreamitems","params":["patient_audit", true, 10, 20],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 2.4 Query by key

```bash
# Latest item for a specific key
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreamkeyitems","params":["patient_audit", "patient-001", true, 1],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# All items for a key
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreamkeyitems","params":["patient_audit", "patient-001", true, 100],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 2.5 List all keys in the stream

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreamkeys","params":["patient_audit", "*", false],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Great for seeing what patient IDs / event types exist.

### 2.6 List all publishers

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreampublishers","params":["patient_audit", "*", false],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Shows which addresses have written to the stream.

---

## 3. Wallet & Addresses

### 3.1 `getaddresses` — wallet addresses

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getaddresses","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 3.2 `getnewaddress` — generate a new one

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getnewaddress","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 3.3 `getbalance` — wallet balance

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getbalance","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 3.4 `validateaddress` — verify an address is valid

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"validateaddress","params":["1ABC..."],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 3.5 `listaddresses` — all addresses with balances

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"listaddresses","params":["*", true],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

---

## 4. Permissions

### 4.1 `listpermissions` — who can do what

```bash
# All permissions for an address
curl -s -u "$AUTH" --data-binary \
  '{"method":"listpermissions","params":["1ABC..."],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# All permissions on the stream
curl -s -u "$AUTH" --data-binary \
  '{"method":"listpermissions","params":["patient_audit.write"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# Everyone with any permission
curl -s -u "$AUTH" --data-binary \
  '{"method":"listpermissions","params":["*"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 4.2 `grant` — give permissions

```bash
# Grant write+read on stream (both scoped to stream!)
curl -s -u "$AUTH" --data-binary \
  '{"method":"grant","params":["1ABC...", "patient_audit.write,patient_audit.read"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

⚠️ **Watch the comma syntax.** `"patient_audit.write,patient_audit.read"` = two stream-scoped permissions. `"patient_audit.write,read"` = one stream-scoped write + one **chain-global** read — broader than intended.

### 4.3 `revoke` — remove permissions

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"revoke","params":["1ABC...", "patient_audit.write"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

---

## 5. Writing to the Stream (publish)

### 5.1 `publish` — hex-encoded payload

MultiChain requires the data payload as **hex**. Helper functions:

```bash
# Text → hex
text_to_hex() { printf '%s' "$1" | xxd -p | tr -d '\n'; }

# JSON → hex
json_to_hex() { printf '%s' "$1" | xxd -p | tr -d '\n'; }
```

Then:

```bash
HEX=$(text_to_hex "hello world")

curl -s -u "$AUTH" --data-binary \
  "{\"method\":\"publish\",\"params\":[\"patient_audit\", \"test-key\", \"$HEX\"],\"id\":1}" \
  -H 'content-type: text/plain' "$RPC"
```

Or one line for a literal:

```bash
# "hello" = 68656c6c6f
curl -s -u "$AUTH" --data-binary \
  '{"method":"publish","params":["patient_audit","test-key","68656c6c6f"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Expected response:

```json
{"result":"<txid>","error":null,"id":1}
```

### 5.2 Publish with options

```bash
# Off-chain (only hash is stored, data goes to offchain store)
curl -s -u "$AUTH" --data-binary \
  '{"method":"publish","params":["patient_audit","key1","68656c6c6f",{"offchain":true}],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 5.3 Publish JSON payload — hex encode

```bash
# {"patientId":123} → 7b2270617469656e744964223a3132337d
curl -s -u "$AUTH" --data-binary \
  '{"method":"publish","params":["patient_audit","patient-001","7b2270617469656e744964223a3132337d"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 5.4 Publish multiple items in one call

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"publishmulti","params":[["patient_audit","k1","68656c6c6f"],["patient_audit","k2","776f726c64"]],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

---

## 6. Reading Individual Items

### 6.1 `getstreamitem` — one item by txid

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getstreamitem","params":["patient_audit","<txid>",true],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 6.2 `gettxoutdata` — get raw data of a stream item

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"gettxoutdata","params":["<txid>", 0],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Response is hex — decode with `xxd -r -p`.

---

## 7. Transactions & Blocks

### 7.1 `listtransactions` — wallet transactions

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"listtransactions","params":["*", 20, 0],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 7.2 `gettransaction` — one transaction

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"gettransaction","params":["<txid>"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 7.3 `getblockcount` — current height

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getblockcount","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 7.4 `getbestblockhash` — latest block

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getbestblockhash","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 7.5 `getblock` — inspect a block

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getblock","params":["<blockhash>", 2],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Verbosity: `0` = raw hex, `1` = block header + txids, `2` = full decoded txs.

---

## 8. Subscriptions

### 8.1 `subscribe` — subscribe this node

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"subscribe","params":["patient_audit"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 8.2 `unsubscribe`

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"unsubscribe","params":["patient_audit"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

**Important:** Without subscription, `liststreamitems` returns `[]` on this node — even if items exist on chain. After publishing from this node, the node auto-subscribes.

---

## 9. Node / Peer Management

### 9.1 `addnode` — manually add a peer

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"addnode","params":["10.0.1.42:6820","add"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 9.2 `connect` — connect to a specific peer

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"connect","params":["10.0.1.42:6820"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 9.3 `getnodeaddresses` — known peers

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getnodeaddresses","params":[10],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

---

## 10. Admin Controls

### 10.1 `pause` / `resume`

```bash
# Pause incoming connections
curl -s -u "$AUTH" --data-binary \
  '{"method":"pause","params":["incoming"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# Pause mining
curl -s -u "$AUTH" --data-binary \
  '{"method":"pause","params":["mining"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# Resume mining
curl -s -u "$AUTH" --data-binary \
  '{"method":"resume","params":["mining"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

### 10.2 `setruntimeparam`

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"setruntimeparam","params":["miningturnover", 0.75],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

---

## 11. Node.js Integration Snippet (for your backend)

Since your backend uses `axios`, here's a drop-in module:

```javascript
// backend/services/multichain.js
const axios = require('axios');
const bc = require('../config/blockchain');

const RPC_URL = `http://${bc.host}:${bc.rpcPort}/`;
const AUTH = { username: bc.user, password: bc.password };

async function rpc(method, params = []) {
  const { data } = await axios.post(
    RPC_URL,
    { method, params, id: Date.now() },
    { auth: AUTH, headers: { 'content-type': 'text/plain' }, timeout: 15000 }
  );
  if (data.error) {
    throw new Error(`RPC ${method} failed: ${JSON.stringify(data.error)}`);
  }
  return data.result;
}

module.exports = {
  // Health
  getInfo:            () => rpc('getinfo'),
  getBlockchainInfo:  () => rpc('getblockchaininfo'),
  getPeerInfo:        () => rpc('getpeerinfo'),

  // Streams
  listStreams:        (verbose = true) => rpc('liststreams', ['*', verbose]),
  getStreamInfo:      (stream) => rpc('getstreaminfo', [stream]),
  listStreamItems:    (stream, verbose = true, count = 10, start = 0) =>
                        rpc('liststreamitems', [stream, verbose, count, start]),
  listStreamKeyItems: (stream, key, verbose = true, count = 1) =>
                        rpc('liststreamkeyitems', [stream, key, verbose, count]),
  listStreamKeys:     (stream) => rpc('liststreamkeys', [stream, '*', false]),
  listStreamPublishers: (stream) => rpc('liststreampublishers', [stream, '*', false]),

  // Publish
  publish: (stream, key, hexData) => rpc('publish', [stream, key, hexData]),

  // Wallet
  getAddresses: () => rpc('getaddresses'),
  getNewAddress: () => rpc('getnewaddress'),
  getBalance:   () => rpc('getbalance'),

  // Permissions
  listPermissions: (target = '*') => rpc('listpermissions', [target]),
  grant: (addr, perms) => rpc('grant', [addr, perms]),
  revoke: (addr, perms) => rpc('revoke', [addr, perms]),

  // Subscriptions
  subscribe:   (stream) => rpc('subscribe', [stream]),
  unsubscribe: (stream) => rpc('unsubscribe', [stream]),

  // Raw
  rpc,
};

// Helper: hex-encode for publish
module.exports.toHex = (input) => {
  const s = typeof input === 'string' ? input : JSON.stringify(input);
  return Buffer.from(s, 'utf8').toString('hex');
};

// Helper: hex-decode a stream item
module.exports.fromHex = (hex) => Buffer.from(hex, 'hex').toString('utf8');
```

Usage in your controllers:

```javascript
const mc = require('../services/multichain');

// Publish an audit event
const payload = { patientId: 123, action: 'viewed', ts: Date.now() };
const hex = mc.toHex(payload);
const txid = await mc.publish('patient_audit', `patient-${payload.patientId}`, hex);

// Read the last 10 events
const items = await mc.listStreamItems('patient_audit', true, 10);
const events = items.map(i => JSON.parse(mc.fromHex(i.data)));
```

---

## 12. Debugging Checklist (in order)

When something doesn't work in the backend, run these in sequence from the **backend container**:

```bash
# 1. Is the MultiChain container reachable?
curl -s -u "$AUTH" --data-binary '{"method":"getinfo","params":[],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# 2. Does the stream exist?
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreams","params":["*", true],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# 3. Is this node subscribed?
curl -s -u "$AUTH" --data-binary \
  '{"method":"getstreaminfo","params":["patient_audit"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
# → look for "subscribed": true

# 4. Does this node have write permission?
curl -s -u "$AUTH" --data-binary \
  '{"method":"listpermissions","params":["patient_audit.write"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"

# 5. Can we publish?
curl -s -u "$AUTH" --data-binary \
  '{"method":"publish","params":["patient_audit","test-key","74657374"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

If step 5 returns `{"result":"<txid>","error":null}` — your backend path is fully functional.

---

## 13. Handy One-Liners

```bash
# Get all stream names
mc liststreams '["*", false]' | jq -r '.result[].name'

# Get the latest 5 items of patient_audit, decoded
mc liststreamitems '["patient_audit", true, 5]' \
  | jq -r '.result[] | {key, txid, data}'

# Count items in a stream
mc liststreamitems '["patient_audit", false, 100000]' \
  | jq '.result | length'

# Get this node's address
mc getinfo '[]' | jq -r '.result.nodeaddress'

# Get all addresses with write permission on the stream
mc listpermissions '["patient_audit.write"]' \
  | jq -r '.result[].address'
```

(Requires `jq` — install with `apt-get install -y jq` in the backend container if missing.)

---

## 14. Priority Order for Your Situation

Given that your `getinfo` shows `streams: 2`, do this **now** from the backend container:

```bash
# What streams exist?
curl -s -u "$AUTH" --data-binary \
  '{"method":"liststreams","params":["*", true],"id":1}' \
  -H 'content-type: text/plain' "$RPC" | jq
```

You'll likely see something like `patient_audit` plus a second stream (maybe `root` or an auto-generated one). Then check subscription state:

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"getstreaminfo","params":["patient_audit"],"id":1}' \
  -H 'content-type: text/plain' "$RPC" | jq '.result.subscribed'
```

If `false`, subscribe:

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"subscribe","params":["patient_audit"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```

Then verify publish works:

```bash
curl -s -u "$AUTH" --data-binary \
  '{"method":"publish","params":["patient_audit","smoke-test","68656c6c6f"],"id":1}' \
  -H 'content-type: text/plain' "$RPC"
```