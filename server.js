const express = require('express');
const axios = require('axios');
const sodium = require('libsodium-wrappers');
const fs = require('fs');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

// Set up Go environment for WASM
const WASM_EXEC_JS = path.join(__dirname, 'vidlink_script.js');
const WASM_FILE = path.join(__dirname, 'vidlink_fu.wasm');

// Load Go polyfill
require(WASM_EXEC_JS);

let getAdvFunc = null;

async function initWasm() {
    if (getAdvFunc) return getAdvFunc;

    await sodium.ready;
    globalThis.sodium = sodium;

    const go = new globalThis.Go();
    const wasmBuffer = fs.readFileSync(WASM_FILE);
    const result = await WebAssembly.instantiate(wasmBuffer, go.importObject);
    go.run(result.instance);

    // Get the global function registered by WASM
    getAdvFunc = globalThis.getAdv;
    return getAdvFunc;
}

app.get('/extract', async (req, res) => {
    const { id, s, e } = req.query;

    if (!id) {
        return res.status(400).json({ error: 'Missing id parameter' });
    }

    try {
        const getAdv = await initWasm();
        if (!getAdv) {
            throw new Error("WASM failed to initialize getAdv");
        }

        const token = getAdv(id);
        const isTv = s && e;
        
        const vidlinkUrl = isTv 
            ? `https://vidlink.pro/api/b/tv/${token}/${s}/${e}?multiLang=0`
            : `https://vidlink.pro/api/b/movie/${token}?multiLang=0`;

        console.log(`[*] Fetching: ${vidlinkUrl}`);

        const response = await axios.get(vidlinkUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Referer': isTv ? `https://vidlink.pro/tv/${id}/${s}/${e}` : `https://vidlink.pro/movie/${id}`,
                'Origin': 'https://vidlink.pro'
            }
        });

        res.json({
            success: true,
            token: token,
            data: response.data
        });

    } catch (error) {
        console.error('Extraction error:', error.message);
        res.status(500).json({ 
            error: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

app.get('/', (req, res) => {
    res.send('Vidlink Extractor API. Use /extract?id=...&s=...&e=...');
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
