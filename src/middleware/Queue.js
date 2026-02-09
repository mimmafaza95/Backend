

const basicAuthMiddleware = (req, res, next) => {
    const auth = { username: 'wiku_id', password: 'rahasia' }; // ✅ Ganti dengan username & password yang aman!
    const query = req.query['token'];
    // if(query != 'kayaraya'){
    //     return res.status(401).json({
    //         success: false,
    //         message: 'Unauthorized'
    //     });
    // }
    const b64auth = (req.headers.authorization || '').split(' ')[1] || '';
    const [user, pass] = Buffer.from(b64auth, 'base64').toString().split(':');
    if (user === auth.username && pass === auth.password) {
        return next();
    }

    res.set('WWW-Authenticate', 'Basic realm="401"');
    res.status(401).send('Unauthorized');
};


export default basicAuthMiddleware;