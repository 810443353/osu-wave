// Bind to loopback only. Public deployments require HTTPS in front of this listener.
const server=require('./relay.cjs').relay()
server.removeAllListeners('request')
server.on('request',require('./api/wave.js'))
server.listen(Number(process.env.PORT||8787),'127.0.0.1')
