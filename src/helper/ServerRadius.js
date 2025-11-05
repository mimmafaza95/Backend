import dgram from "dgram";
import radius from 'radius';
import md4 from 'js-md4';
import { Buffer } from 'buffer';
import forge from 'node-forge';
import path from "path";

import VendorRadius from "../models/VendorRadius.js";
import Vendor from "../models/Vendor.js";
import * as Sentry from "@sentry/node";
import AccountList from "../models/AccountList.js";
import { Op } from "sequelize";
import VoucherGenerator from "../models/VoucherGenerator.js";
import crypto from "crypto";
import __dirname from "../config/dirname.js";
import Member from "../models/Member.js";

export const startRadiusServer = () => {
    try {

        radius.add_dictionary(path.join(__dirname, '../../dictionary_mikrotik/share/dictionary'));
        radius.add_dictionary(path.join(__dirname, '../../dictionary_mikrotik/share/dictionary.mikrotik'));
        const server = dgram.createSocket('udp4');
        // console.log(path.join(__dirname, '../../dictionary_mikrotik/share/dictionary.mikrotik') ,'ini path')
        server.on("message", async (msg, rinfo) => {
            debounce(verifyUser(server, msg, rinfo), 1000)
        });

        server.on('accounting', (req, res) => {
            console.log(req, 'hasil accounting')
        })

        server.on("listening", () => {
            const address = server.address();
            console.log("RADIUS server listening on " + address.address + ":" + address.port);
        });

        server.bind(1812);

    } catch (error) {
        console.log(error)
        Sentry.captureException(error)
    }
};


export const startAccounting = () => {
    try {
        const server = dgram.createSocket('udp4');

        server.on("message", async (msg, rinfo) => {
            debounce(addAccounting(server, msg, rinfo), 1000)
        });

        server.on("listening", () => {
            const address = server.address();
            console.log("RADIUS server listening on " + address.address + ":" + address.port);
        });

        server.bind(1813);
    } catch (error) {
        console.log(error)
        Sentry.captureException(error)
    }
}


const debounce = (func, wait) => {
    let timeout;
    console.log('masuk nih')
    return function (...args) {
        const context = this;
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(context, args), wait);
    };
};

async function addAccounting(server, msg, rinfo) {
    try {
        var username, password, packet;
        console.log(rinfo, 'ini masuk radius')
        const getRadius = await VendorRadius.findOne({
            where: {
                mikrotikIp: rinfo.address
            },
            include: {
                model: Vendor,
                required: true,
                where: {
                    status: 1
                }
            },
            raw: true,
            nest: true
        })
        if (getRadius) {
            packet = radius.decode({
                packet: msg,
                secret: getRadius.secret
            });
            const acctStatusType = packet.attributes['Acct-Status-Type'];
            switch (acctStatusType) {
                case 'Start':
                    console.log('Session Start:', {
                        username: packet.attributes['User-Name'],
                        sessionId: packet.attributes['Acct-Session-Id'],
                        ipAddress: packet.attributes['Framed-IP-Address'],
                        timestamp: packet.attributes['Event-Timestamp'],
                    });
                    // Simpan ke database (misalnya untuk mencatat session baru)
                    break;

                case 'Stop':
                    console.log('Session Stop:', {
                        username: packet.attributes['User-Name'],
                        sessionId: packet.attributes['Acct-Session-Id'],
                        ipAddress: packet.attributes['Framed-IP-Address'],
                        timestamp: packet.attributes['Event-Timestamp'],
                    });
                    // Simpan ke database untuk menutup session
                    break;

                case 'Interim-Update':
                    console.log('Interim Update:', {
                        username: packet.attributes['User-Name'],
                        sessionId: packet.attributes['Acct-Session-Id'],
                        ipAddress: packet.attributes['Framed-IP-Address'],
                        timestamp: packet.attributes['Event-Timestamp'],
                    });
                    // Update status pengguna di database
                    break;

                default:
                    console.log('Unknown Acct-Status-Type:', acctStatusType);
                    break;
            }

            const response = radius.encode_response({
                packet,
                code: 'Accounting-Response',
                secret: getRadius.secret,
            });

            server.send(response, 0, response.length, rinfo.port, rinfo.address, (err) => {
                if (err) {
                    console.error('Error sending Accounting-Response:', err);
                } else {
                    console.log('Accounting-Response sent.');
                }
            });
        }
    } catch (error) {
        console.error(`Error processing packet: ${error}`);
        console.error(`Received raw packet:`, msg);
    }
}

async function verifyUser(server, msg, rinfo) {
    try {
        var username, password, packet;
        console.log(rinfo, 'ini masuk radius')
        const getRadius = await VendorRadius.findOne({
            where: {
                mikrotikIp: rinfo.address
            },
            include: {
                model: Vendor,
                required: true,
                where: {
                    status: 1
                }
            },
            raw: true,
            nest: true
        })
        if (getRadius) {
            packet = radius.decode({
                packet: msg,
                secret: getRadius.secret.toString(),
                raw: true
            });

            console.log(packet, 'ini packet nya')
            let parameters = {
                packet,
                code: null,
                secret: getRadius.secret.toString()
            }

            if (packet.code != 'Access-Request') {
                return;
            }

            username = packet.attributes['User-Name'];
            password = packet.attributes?.['User-Password'] || null;

            const cekMember = await AccountList.findOne({
                where: {
                    username: username,
                    vendorId: {
                        [Op.like]: `%${getRadius.vendorId}%`
                    }
                },
                include: [{
                    model: VoucherGenerator,
                    required: false
                }, {
                    model: Member,
                    required : false
                }],
                raw: true,
                nest: true
            })

            console.log(username,cekMember,getRadius, 'ini cek member')

            if (cekMember) {
                if (packet.attributes?.['CHAP-Challenge'] && packet.attributes['CHAP-Password']) {
                    const chapChallenge = Buffer.from(packet.attributes['CHAP-Challenge'], 'binary');
                    const chapPassword = Buffer.from(packet.attributes['CHAP-Password'], 'binary');
                    const ids = Buffer.from([chapPassword[0]]); // ID ada di byte pertama
                    const receivedHash = chapPassword.slice(2); // Hash mulai dari byte kedua
                    const userPassword = Buffer.from(cekMember.password || cekMember.username);
                    const calculatedHash = crypto.createHash('md5')
                        .update(Buffer.concat([ids, userPassword, chapChallenge]))
                        .digest();
                    console.log(receivedHash.equals(calculatedHash.slice(1)),'apakah ini benar')
                    if (receivedHash.equals(calculatedHash.slice(1))) {
                        password = cekMember.password
                        if (cekMember.voucher_generator) {
                            await AccountList.update({
                                status: 1
                            }, {
                                where: {
                                    id: cekMember.id
                                }
                            })
                        }
                    }
                }

                if (cekMember.member && cekMember.member?.['memberType'] == 'ppoe') {
                    const vendorId = Buffer.alloc(4);      // 4 byte vendor ID
                    vendorId.writeUInt32BE(14988);         // 14988 = Mikrotik
                    console.log('masuk ke member ppoe')
                    const groupValue = Buffer.from(cekMember.profile.toString(), "utf8");
                    const vendorType = Buffer.from([3]);   // 1 = Mikrotik-Group
                    const vendorLen = Buffer.from([groupValue.length + 2]); // type(1)+len(1)+value
                    const mikrotikGroupVsa = Buffer.concat([vendorId, vendorType, vendorLen, groupValue]);

                    parameters['attributes'] = [
                        ["User-Name", username],
                        ["Service-Type", "Framed-User"],
                        ["Framed-Protocol", "PPP"],
                        ["Vendor-Specific", mikrotikGroupVsa],
                    ];
                } else {
                    parameters['attributes'] = [
                        ["User-Name", username],
                        ["Filter-Id", cekMember.profile.toString()],
                    ];
                }

                if (username == cekMember.username && password == cekMember.password) {
                    parameters.code = 'Access-Accept';
                } else {
                    parameters.code = 'Access-Reject';
                }
            } else {
                parameters.code = 'Access-Reject';
            }
            console.log('parameters', parameters)
            var response = radius.encode_response(parameters);
            console.log('Sending ' + parameters.code + ' for user ' + username);
            server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
                if (err) {
                    console.log('Error sending response to ', rinfo);
                }
            });
        } else {
            packet = radius.decode({
                packet: msg,
                secret: 'x'
            });
            let parameters = {
                packet,
                code: 'Access-Reject',
                secret: 'x'
            }
            var response = radius.encode_response(parameters);
            server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
                if (err) {
                    console.log('Error sending response to ', rinfo);
                }
            });
        }
        return true
    } catch (error) {
        console.error(`Error processing packet: ${error}`);
        console.error(`Received raw packet:`, msg);
    }
}


function parseVSA(rawAttributes) {
    const vsas = [];
    for (const [type, buf] of rawAttributes) {
        if (type === 26) { // Vendor-Specific
            const vendorId = buf.readUInt32BE(0);
            // there may be multiple vendor sub-attributes one after another;
            // we will iterate them
            let offset = 4;
            while (offset < buf.length) {
                const vendorType = buf.readUInt8(offset);
                const vendorLen = buf.readUInt8(offset + 1);
                const vendorData = buf.slice(offset + 2, offset + vendorLen);
                vsas.push({ vendorId, vendorType, vendorLength: vendorLen, vendorData });
                offset += vendorLen;
            }
        }
    }
    return vsas;
}


function verifyMSCHAPv2(challenge8, responseBuf, username, password) {
    if (!challenge8 || !responseBuf) return false;

    // responseBuf structure (per RFC):
    // byte 0 = OpCode (1?)
    // byte 1 = MS-CHAPv2 Flags
    // byte 2..17 = Peer Challenge (16 bytes)
    // byte 18..25 = Reserved? (some implementations differ) -- standard: NT-Response starts at 26
    // byte 26..49 = NT-Response (24 bytes)
    // byte 50.. = Username (optional)
    if (responseBuf.length < 50) return false;

    const peerChallenge = responseBuf.slice(2, 18); // 16 bytes
    const ntResponse = responseBuf.slice(26, 50); // 24 bytes

    // compute ChallengeHash
    const challengeHash = computeChallengeHash(peerChallenge, username, challenge8); // 8 bytes

    // compute expected NT response using password
    const passwordHash = ntPasswordHash(password); // 16 bytes
    const expectedNTResponse = generateNTResponse(challengeHash, passwordHash); // 24 bytes

    return ntResponse.equals(expectedNTResponse);
}

function computeChallengeHash(peerChallenge, username, authChallenge) {
    // challengeHash = SHA1(peerChallenge + authChallenge + username) then first 8 bytes
    const sha1 = crypto.createHash('sha1');
    sha1.update(peerChallenge);
    sha1.update(authChallenge);
    sha1.update(Buffer.from(username, 'utf8'));
    const full = sha1.digest();
    return full.slice(0, 8);
}

function generateNTResponse(challenge8, passwordHash16) {
    // pad passwordHash to 21 bytes with zeros
    const padded = Buffer.alloc(21, 0);
    passwordHash16.copy(padded, 0, 0, 16);

    const res1 = desEncrypt(challenge8, padded.slice(0, 7));
    const res2 = desEncrypt(challenge8, padded.slice(7, 14));
    const res3 = desEncrypt(challenge8, padded.slice(14, 21));

    return Buffer.concat([res1, res2, res3]); // 24 bytes
}

function ntPasswordHash(password) {
    return Buffer.from(md4(Buffer.from(password, 'utf16le')), 'hex');
}

// DES encrypt pakai pure JS
function desEncrypt(clear8, key7) {
    const key8 = insertParityBits(key7);

    // Forge expects strings, so convert Buffer → binary string
    const keyStr = key8.toString('binary');
    const dataStr = clear8.toString('binary');

    const cipher = forge.cipher.createCipher('DES-ECB', keyStr);
    cipher.start();
    cipher.update(forge.util.createBuffer(dataStr));
    cipher.finish();

    const encrypted = cipher.output.getBytes();
    return Buffer.from(encrypted, 'binary');
}

// Sisipkan parity bit di key
function insertParityBits(key7) {
    const key8 = Buffer.alloc(8);
    key8[0] = key7[0] & 0xFE;
    key8[1] = ((key7[0] << 7) | (key7[1] >> 1)) & 0xFE;
    key8[2] = ((key7[1] << 6) | (key7[2] >> 2)) & 0xFE;
    key8[3] = ((key7[2] << 5) | (key7[3] >> 3)) & 0xFE;
    key8[4] = ((key7[3] << 4) | (key7[4] >> 4)) & 0xFE;
    key8[5] = ((key7[4] << 3) | (key7[5] >> 5)) & 0xFE;
    key8[6] = ((key7[5] << 2) | (key7[6] >> 6)) & 0xFE;
    key8[7] = (key7[6] << 1) & 0xFE;
    // set parity bit (least significant bit) such that each byte has odd parity
    for (let i = 0; i < 8; i++) {
        let b = key8[i];
        let ones = b.toString(2).split('1').length - 1;
        if ((ones % 2) === 0) key8[i] |= 1; // make parity odd
        else key8[i] &= 0xFE;
    }
    return key8;
}

function createMD5Hash(buffer) {
    return crypto.createHash('md5').update(buffer).digest();
}

function verifyCHAPPassword(challenge, chapPassword, password) {
    const dataToHash = Buffer.concat([Buffer.from(password), challenge]);

    // Hitung hash MD5 dari gabungan password dan challenge
    const expectedResponse = crypto.createHash('md5').update(dataToHash).digest();

    // Bandingkan respons dengan cara yang aman terhadap timing attack
    if (Buffer.compare(expectedResponse, chapPassword) === 0) {
        return true; // Autentikasi berhasil
    } else {
        return false; // Autentikasi gagal
    }
}

function getSaltFromRADIUS(radiusPacket) {
    // Cari atribut yang mengandung salt
    const saltAttribute = radiusPacket.getAttribute('NAS-IP-Address'); // Contoh

    // Jika atribut ditemukan, ekstrak nilai salt
    if (saltAttribute) {
        return saltAttribute;
    } else {
        // Handle kasus di mana salt tidak ditemukan
        console.error('Salt not found in RADIUS packet');
        return null;
    }
}


function generateCHAPResponse(password, challenge) {
    // Gabungkan password dengan CHAP-Challenge
    const data = password + challenge.toString('hex');

    // Hash menggunakan MD5
    const hash = crypto.createHash('md5');
    hash.update(data);

    return hash.digest();
}
