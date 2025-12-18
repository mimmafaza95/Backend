import dgram from "dgram";
import radius from 'radius';
import md4 from 'js-md4';
import { Buffer } from 'buffer';
import crypto from "crypto";
import path from "path";

import VendorRadius from "../models/VendorRadius.js";
import Vendor from "../models/Vendor.js";
import * as Sentry from "@sentry/node";
import AccountList from "../models/AccountList.js";
import { Op } from "sequelize";
import VoucherGenerator from "../models/VoucherGenerator.js";
import __dirname from "../config/dirname.js";
import Member from "../models/Member.js";

// Helper function untuk MS-CHAP
function generateNTResponse(challenge, peerChallenge, username, password) {
    // Generate NT-Hash dari password
    const passwordBuffer = Buffer.from(password, 'utf16le');
    const ntHashHex = md4(passwordBuffer);
    const ntHash = Buffer.from(ntHashHex, 'hex');
    
    // Generate Challenge Hash
    const challengeHash = crypto.createHash('sha1')
        .update(peerChallenge)
        .update(challenge)
        .update(Buffer.from(username, 'utf8'))
        .digest()
        .slice(0, 8);
    
    // Generate NT Response menggunakan DES
    return desEncrypt(ntHash, challengeHash);
}

function desEncrypt(key, data) {
    // Expand key dari 16 bytes menjadi 21 bytes dengan padding
    const expandedKey = Buffer.concat([key, Buffer.alloc(5, 0)]);
    
    const result = Buffer.alloc(24);
    
    // Proses 3 blok DES
    for (let i = 0; i < 3; i++) {
        const desKey = expandedKey.slice(i * 7, i * 7 + 7);
        const key64 = createDesKey(desKey);
        
        const cipher = crypto.createCipheriv('des-ecb', key64, '');
        cipher.setAutoPadding(false);
        const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
        encrypted.copy(result, i * 8);
    }
    
    return result;
}

function createDesKey(key7) {
    // Konversi 7 bytes key menjadi 8 bytes DES key dengan parity bits
    const key8 = Buffer.alloc(8);
    
    key8[0] = key7[0] & 0xfe;
    key8[1] = ((key7[0] << 7) | (key7[1] >> 1)) & 0xfe;
    key8[2] = ((key7[1] << 6) | (key7[2] >> 2)) & 0xfe;
    key8[3] = ((key7[2] << 5) | (key7[3] >> 3)) & 0xfe;
    key8[4] = ((key7[3] << 4) | (key7[4] >> 4)) & 0xfe;
    key8[5] = ((key7[4] << 3) | (key7[5] >> 5)) & 0xfe;
    key8[6] = ((key7[5] << 2) | (key7[6] >> 6)) & 0xfe;
    key8[7] = (key7[6] << 1) & 0xfe;
    
    return key8;
}

// Generate Authenticator Response untuk MS-CHAPv2
function generateAuthenticatorResponse(password, ntResponse, peerChallenge, challenge, username) {
    const passwordBuffer = Buffer.from(password, 'utf16le');
    const ntHashHex = md4(passwordBuffer);
    const ntHash = Buffer.from(ntHashHex, 'hex');
    const passwordHashHashHex = md4(ntHash);
    const passwordHashHash = Buffer.from(passwordHashHashHex, 'hex');
    
    const magic1 = Buffer.from([
        0x4D, 0x61, 0x67, 0x69, 0x63, 0x20, 0x73, 0x65, 0x72, 0x76,
        0x65, 0x72, 0x20, 0x74, 0x6F, 0x20, 0x63, 0x6C, 0x69, 0x65,
        0x6E, 0x74, 0x20, 0x73, 0x69, 0x67, 0x6E, 0x69, 0x6E, 0x67,
        0x20, 0x63, 0x6F, 0x6E, 0x73, 0x74, 0x61, 0x6E, 0x74
    ]);
    
    const magic2 = Buffer.from([
        0x50, 0x61, 0x64, 0x20, 0x74, 0x6F, 0x20, 0x6D, 0x61, 0x6B,
        0x65, 0x20, 0x69, 0x74, 0x20, 0x64, 0x6F, 0x20, 0x6D, 0x6F,
        0x72, 0x65, 0x20, 0x74, 0x68, 0x61, 0x6E, 0x20, 0x6F, 0x6E,
        0x65, 0x20, 0x69, 0x74, 0x65, 0x72, 0x61, 0x74, 0x69, 0x6F,
        0x6E
    ]);
    
    const sha1 = crypto.createHash('sha1');
    sha1.update(passwordHashHash);
    sha1.update(ntResponse);
    sha1.update(magic1);
    const digest = sha1.digest();
    
    const challengeHash = crypto.createHash('sha1')
        .update(peerChallenge)
        .update(challenge)
        .update(Buffer.from(username, 'utf8'))
        .digest()
        .slice(0, 8);
    
    const authResponse = crypto.createHash('sha1')
        .update(digest)
        .update(challengeHash)
        .update(magic2)
        .digest();
    
    return authResponse;
}

// Verify MS-CHAP
function verifyMSChap(password, challenge, response) {
    try {
        const passwordBuffer = Buffer.from(password, 'utf16le');
        const ntHashHex = md4(passwordBuffer);
        const ntHash = Buffer.from(ntHashHex, 'hex');
        const expectedResponse = desEncrypt(ntHash, challenge);
        return expectedResponse.equals(response);
    } catch (error) {
        console.error('Error verifying MS-CHAP:', error);
        return false;
    }
}

// Verify MS-CHAPv2
function verifyMSChapV2(password, challenge, peerChallenge, response, username) {
    try {
        const expectedResponse = generateNTResponse(challenge, peerChallenge, username, password);
        return expectedResponse.equals(response);
    } catch (error) {
        console.error('Error verifying MS-CHAPv2:', error);
        return false;
    }
}

// Verify CHAP (existing function)
function verifyChap(password, chapPassword, chapChallenge) {
    try {
        const chapChallengeBuf = Buffer.from(chapChallenge, 'binary');
        const chapPasswordBuf = Buffer.from(chapPassword, 'binary');
        const chapId = chapPasswordBuf[0];
        const receivedHash = chapPasswordBuf.slice(1);
        
        const calculatedHash = crypto.createHash('md5')
            .update(Buffer.from([chapId]))
            .update(Buffer.from(password))
            .update(chapChallengeBuf)
            .digest();
        
        return receivedHash.equals(calculatedHash);
    } catch (error) {
        console.error('Error verifying CHAP:', error);
        return false;
    }
}

async function verifyUser(server, msg, rinfo) {
    try {
        var username, password, packet;
        console.log(rinfo.address, 'ini address');
        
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
        });
        
        if (getRadius) {
            packet = radius.decode({
                packet: msg,
                secret: getRadius.secret.toString(),
                raw: true
            });

            console.log(packet, 'ini packet nya');
            
            let parameters = {
                packet,
                code: null,
                secret: getRadius.secret.toString()
            };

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
                    required: false,
                }],
                raw: true,
                nest: true
            });

            console.log(username, cekMember, getRadius, 'ini cek member');

            if (cekMember) {
                let isAuthenticated = false;
                password = cekMember.password;

                // Cek apakah ada Vendor-Specific attributes (untuk MS-CHAP dari MikroTik)
                const vendorAttrs = packet.attributes['Vendor-Specific'] || {};

                // MS-CHAPv2 Authentication (prioritas tertinggi)
                if (vendorAttrs['MS-CHAP2-Response']) {
                    console.log('Using MS-CHAPv2 authentication');
                    const msChapResponse = Buffer.isBuffer(vendorAttrs['MS-CHAP2-Response']) 
                        ? vendorAttrs['MS-CHAP2-Response']
                        : Buffer.from(vendorAttrs['MS-CHAP2-Response'], 'binary');
                    const challenge = Buffer.isBuffer(vendorAttrs['MS-CHAP-Challenge'])
                        ? vendorAttrs['MS-CHAP-Challenge']
                        : Buffer.from(vendorAttrs['MS-CHAP-Challenge'], 'binary');
                    
                    console.log('MS-CHAP2-Response length:', msChapResponse.length);
                    console.log('MS-CHAP-Challenge length:', challenge.length);
                    console.log('MS-CHAP2-Response:', msChapResponse.toString('hex'));
                    console.log('MS-CHAP-Challenge:', challenge.toString('hex'));
                    
                    // MS-CHAP2-Response format: Ident (1) + Flags (1) + Peer-Challenge (16) + Reserved (8) + NT-Response (24)
                    const peerChallenge = msChapResponse.slice(2, 18);
                    const ntResponse = msChapResponse.slice(26, 50);
                    
                    console.log('Peer-Challenge:', peerChallenge.toString('hex'));
                    console.log('NT-Response:', ntResponse.toString('hex'));
                    
                    isAuthenticated = verifyMSChapV2(
                        cekMember.password || cekMember.username,
                        challenge,
                        peerChallenge,
                        ntResponse,
                        username
                    );
                    
                    if (isAuthenticated) {
                        // Generate MS-CHAP2-Success untuk response
                        const authResponse = generateAuthenticatorResponse(
                            cekMember.password || cekMember.username,
                            ntResponse,
                            peerChallenge,
                            challenge,
                            username
                        );
                        
                        const ident = msChapResponse[0];
                        const successMessage = `S=${authResponse.toString('hex').toUpperCase()}`;
                        const msChap2Success = Buffer.concat([
                            Buffer.from([ident]),
                            Buffer.from(successMessage, 'utf8')
                        ]);
                        
                        console.log('MS-CHAP2-Success:', msChap2Success.toString('hex'));
                        
                        // Tambahkan MS-CHAP2-Success sebagai Vendor-Specific attribute
                        const vendorId = Buffer.alloc(4);
                        vendorId.writeUInt32BE(311); // Microsoft vendor ID
                        
                        const vendorType = Buffer.from([26]); // MS-CHAP2-Success type
                        const vendorLen = Buffer.from([msChap2Success.length + 2]);
                        const msChap2SuccessVsa = Buffer.concat([vendorId, vendorType, vendorLen, msChap2Success]);
                        
                        // Simpan untuk ditambahkan ke attributes nanti
                        parameters['msChap2SuccessVsa'] = msChap2SuccessVsa;
                    }
                }
                // MS-CHAP Authentication
                else if (vendorAttrs['MS-CHAP-Response']) {
                    console.log('Using MS-CHAP authentication');
                    const msChapResponse = Buffer.isBuffer(vendorAttrs['MS-CHAP-Response'])
                        ? vendorAttrs['MS-CHAP-Response']
                        : Buffer.from(vendorAttrs['MS-CHAP-Response'], 'binary');
                    const challenge = Buffer.isBuffer(vendorAttrs['MS-CHAP-Challenge'])
                        ? vendorAttrs['MS-CHAP-Challenge']
                        : Buffer.from(vendorAttrs['MS-CHAP-Challenge'], 'binary');
                    
                    // MS-CHAP-Response format: Ident (1) + Flags (1) + LM-Response (24) + NT-Response (24)
                    const ntResponse = msChapResponse.slice(26, 50);
                    
                    isAuthenticated = verifyMSChap(
                        cekMember.password || cekMember.username,
                        challenge,
                        ntResponse
                    );
                }
                // CHAP Authentication
                else if (packet.attributes?.['CHAP-Challenge'] && packet.attributes['CHAP-Password']) {
                    console.log('Using CHAP authentication');
                    isAuthenticated = verifyChap(
                        cekMember.password || cekMember.username,
                        packet.attributes['CHAP-Password'],
                        packet.attributes['CHAP-Challenge']
                    );
                }
                // PAP Authentication (fallback)
                else if (password) {
                    console.log('Using PAP authentication');
                    isAuthenticated = (password === cekMember.password);
                }

                console.log('Authentication result:', isAuthenticated);

                // Update status untuk voucher generator
                if (isAuthenticated && cekMember.voucher_generator) {
                    await AccountList.update({
                        status: 1
                    }, {
                        where: {
                            id: cekMember.id
                        }
                    });
                }

                // Setup attributes berdasarkan member type
                if (cekMember.member && cekMember.member?.['memberType'] == 'ppoe') {
                    let profiles = cekMember.member.isolir ? "SUSPEND" : cekMember.profile.toString();
                    const vendorId = Buffer.alloc(4);
                    vendorId.writeUInt32BE(14988); // MikroTik vendor ID
                    
                    const groupValue = Buffer.from(profiles, "utf8");
                    const vendorType = Buffer.from([3]); // Mikrotik-Group
                    const vendorLen = Buffer.from([groupValue.length + 2]);
                    const mikrotikGroupVsa = Buffer.concat([vendorId, vendorType, vendorLen, groupValue]);

                    parameters['attributes'] = [
                        ["User-Name", username],
                        ["Service-Type", "Framed-User"],
                        ["Framed-Protocol", "PPP"],
                        ["Vendor-Specific", mikrotikGroupVsa],
                    ];
                    
                    // Tambahkan MS-CHAP2-Success jika ada
                    if (parameters['msChap2SuccessVsa']) {
                        parameters['attributes'].push(["Vendor-Specific", parameters['msChap2SuccessVsa']]);
                    }
                } else {
                    parameters['attributes'] = [
                        ["User-Name", username],
                        ["Filter-Id", cekMember.profile.toString()],
                    ];
                    
                    // Tambahkan MS-CHAP2-Success jika ada
                    if (parameters['msChap2SuccessVsa']) {
                        parameters['attributes'].push(["Vendor-Specific", parameters['msChap2SuccessVsa']]);
                    }
                }

                // Set response code
                if (isAuthenticated && cekMember.member.status == 1) {
                    parameters.code = 'Access-Accept';
                } else {
                    parameters.code = 'Access-Reject';
                }
            } else {
                parameters.code = 'Access-Reject';
            }
            
            console.log('parameters', parameters);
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
            };
            var response = radius.encode_response(parameters);
            server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
                if (err) {
                    console.log('Error sending response to ', rinfo);
                }
            });
        }
        return true;
    } catch (error) {
        console.error(`Error processing packet: ${error}`);
        console.error(`Received raw packet:`, msg);
    }
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

export const startRadiusServer = () => {
    try {
        radius.add_dictionary(path.join(__dirname, '../../dictionary_mikrotik/share/dictionary'));
        radius.add_dictionary(path.join(__dirname, '../../dictionary_mikrotik/share/dictionary.mikrotik'));
        
        const server = dgram.createSocket('udp4');
        
        server.on("message", async (msg, rinfo) => {
            debounce(verifyUser(server, msg, rinfo), 1000);
        });

        server.on('accounting', (req, res) => {
            console.log(req, 'hasil accounting');
        });

        server.on("listening", () => {
            const address = server.address();
            console.log("RADIUS server listening on " + address.address + ":" + address.port);
        });

        server.bind(1812);

    } catch (error) {
        console.log(error);
        Sentry.captureException(error);
    }
};