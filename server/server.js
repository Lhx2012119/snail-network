'use strict';
const http=require('http');
const PORT=Number(process.env.PORT||8090);
const HOST=process.env.HOST||'0.0.0.0';
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/plain'});res.end('ok');});
server.listen(PORT,HOST);
