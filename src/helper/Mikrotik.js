import { RouterOSAPI } from 'node-routeros';

export const clientMikrotik = (req) => {
   const mikrotik = new RouterOSAPI({
        host: req.host,
        port : req.port,
        user: req.username,
        password: req.password,
        logging: true,
        timeout: 30 // Tambah batas waktu timeout menjadi 30 detik
    });
    
    // Mencegah server restart jika terjadi error/timeout asinkron di node-routeros
    mikrotik.on("error", (err) => {
      console.error("[Mikrotik Helper] Error Event:", err?.message);
    });
    mikrotik.on("timeout", (err) => {
      console.error("[Mikrotik Helper] Timeout Event:", err?.message || "Timed out");
    });

    return mikrotik
}


// host: 'id-17.hostddns.us',
// port : 4464,
// user: 'abdur',
// password: 'kasep',
// logging: true 
// export default clientMikrotik;