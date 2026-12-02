import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.pdf':'application/pdf'};
const portArg = process.argv.indexOf('--port');
const port = Number(portArg === -1 ? process.env.PORT || 3000 : process.argv[portArg+1]);
http.createServer(async (req,res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file = path.resolve(root,'.' + (pathname.endsWith('/') ? pathname+'index.html' : pathname));
    if (!file.startsWith(root)) throw Error();
    const body = await readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream'}).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port,'0.0.0.0',()=>console.log('Serving on port',port));
