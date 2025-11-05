import fs from 'fs';

export const deleteUserSecret = (ip) => {
    try {
        const filePath = '/etc/ppp/chap-secrets';
        const data = fs.readFileSync(filePath, 'utf8');
        let result = data
            .split('\n')
            .filter(line => line.trim() !== '' && !line.startsWith('#'))
            .map(line => {
                const [username, server, password, ip] = line.split(/\s+/);
                return { username, server, password, ip };
            });

        result = result.filter(item => item.ip !== ip)

        let listCreated = []
        result.forEach(items => {
            const formatCreateText = formatChapSecret({
                username: items.username,
                password: items.password,
                ip: items.ip
            })
            listCreated.push(formatCreateText)
        })
        let dataToCreate = listCreated.join('\n')
        fs.writeFileSync(filePath, dataToCreate, { mode: 0o600 });

        return {
            success: true,
            message: 'User secret deleted successfully'
        };
    } catch (error) {
        return {
            success: false,
            message: error.toString() || 'An error occurred while updating user secret'
        };
    }
}

export const formatChapSecret = (user) => {
    return `${user.username}\tl2tpd\t${user.password}\t${user.ip}`;
}


export const getListUserSecret = async () => {
    try {
        const filePath = '/etc/ppp/chap-secrets';
        const data = fs.readFileSync(filePath, 'utf8');
        let result = data
            .split('\n')
            .filter(line => line.trim() !== '' && !line.startsWith('#'))
            .map(line => {
                const [username, server, password, ip] = line.split(/\s+/);
                return { username, server, password, ip };
            });
        return result
    } catch (error) {
        return {
            success: false,
            message : error.toString()
        }
    }
}

export const createUserSecret = async (user) => {
    try {
        const filePath = '/etc/ppp/chap-secrets';
        const data = fs.readFileSync(filePath, 'utf8');
        let result = data
            .split('\n')
            .filter(line => line.trim() !== '' && !line.startsWith('#'))
            .map(line => {
                const [username, server, password, ip] = line.split(/\s+/);
                return { username, server, password, ip };
            });

        let newIpAddress = generateNextAvailableIP(result.map(item => {
            return {
                ip: item.ip
            }
        }))

        result.push({
            username: user.username,
            server: 'l2tpd',
            password: user.password,
            ip: newIpAddress
        });

        let listCreated = []
        result.forEach(items => {
            const formatCreateText = formatChapSecret({
                username: items.username,
                password: items.password,
                ip: items.ip
            })
            listCreated.push(formatCreateText)
        })
        let dataToCreate = listCreated.join('\n')
        fs.writeFileSync(filePath, dataToCreate, { mode: 0o600 });

        return {
            success: true,
            message: 'User secret created successfully',
            data: {
                host: newIpAddress,
                username: user.username,
                password: user.password
            }
        };
    } catch (error) {
        return {
            success: false,
            message: error.toString() || 'An error occurred while creating user secret',
            data: {}
        };
    }
}

export const generateNextAvailableIP = (usedIpArray) => {
    const usedSet = new Set(usedIpArray.map(entry => entry.ip));

    const excludedIPs = new Set([
        "10.100.0.1"
    ]);

    const maxSubnet = 255;
    const minHost = 1;
    const maxHost = 254;

    for (let subnet = 0; subnet <= maxSubnet; subnet++) {
        for (let host = minHost; host <= maxHost; host++) {
            const candidate = `10.100.${subnet}.${host}`;
            if (excludedIPs.has(candidate)) continue; // skip IP yang dikecualikan
            if (!usedSet.has(candidate)) {
                return candidate;
            }
        }
    }

    throw new Error("Semua IP dalam rentang 172.16.0.1 - 172.16.255.254 telah digunakan");
}