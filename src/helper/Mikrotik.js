import { RouterOSAPI } from 'node-routeros';

export const clientMikrotik = (req) => {
   const mikrotik = new RouterOSAPI({
        host: req.host,
        port : req.port,
        user: req.username,
        password: req.password,
        logging: true 
    });
    return mikrotik
}


// host: 'id-17.hostddns.us',
// port : 4464,
// user: 'abdur',
// password: 'kasep',
// logging: true 
// export default clientMikrotik;