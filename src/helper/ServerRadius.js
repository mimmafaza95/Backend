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
        // chapPassword dan chapChallenge sudah dalam bentuk Buffer
        // Tidak perlu konversi lagi
        const chapPasswordBuf = chapPassword;
        const chapChallengeBuf = chapChallenge;
        
        // Byte pertama adalah CHAP ID
        const chapId = chapPasswordBuf[0];
        
        // 16 byte berikutnya adalah hash yang diterima
        const receivedHash = chapPasswordBuf.slice(1);
        
        console.log('CHAP ID:', chapId);
        console.log('Received Hash:', receivedHash.toString('hex'));
        console.log('Challenge:', chapChallengeBuf.toString('hex'));
        console.log('Password:', password);
        
        // Hitung hash dengan MD5(ID + Password + Challenge)
        const calculatedHash = crypto.createHash('md5')
            .update(Buffer.from([chapId]))
            .update(Buffer.from(password, 'utf8')) // Pastikan encoding UTF-8
            .update(chapChallengeBuf)
            .digest();
        
        console.log('Calculated Hash:', calculatedHash.toString('hex'));
        
        const isValid = receivedHash.equals(calculatedHash);
        console.log('CHAP Valid:', isValid);
        
        return isValid;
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
                    console.log('CHAP-Challenge (hex):', packet.attributes['CHAP-Challenge'].toString('hex'));
                    console.log('CHAP-Password (hex):', packet.attributes['CHAP-Password'].toString('hex'));
                    console.log('Username:', packet.attributes['User-Name']);
                    console.log('Testing password:', cekMember.password || cekMember.username);
                    
                    isAuthenticated = verifyChap(
                        cekMember.password || cekMember.username,
                        packet.attributes['CHAP-Password'],
                        packet.attributes['CHAP-Challenge']
                    );
                }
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
                    
                    if (parameters['msChap2SuccessVsa']) {
                        if (!parameters['attributes']['Vendor-Specific']) {
                            parameters['attributes']['Vendor-Specific'] = [];
                        }
                        parameters['attributes']['Vendor-Specific'].push(parameters['msChap2SuccessVsa']);
                    }
                }

                if (isAuthenticated) {
                    const hasActiveMember = cekMember.member?.status === 1;
                    const hasVoucher = Boolean(cekMember.voucher_generator);
                    
                    if (hasActiveMember || hasVoucher) {
                        parameters.code = 'Access-Accept';
                        // PERBAIKAN: Tambahkan identifier
                        console.log(`✓ Access granted for ${packet.attributes['User-Name']}`);
                    } else {
                        parameters.code = 'Access-Reject';
                        // PERBAIKAN: Tambahkan identifier
                        console.log(`✗ Access denied: Inactive member for ${packet.attributes['User-Name']}`);
                    }
                } else {
                    parameters.code = 'Access-Reject';
                    // PERBAIKAN: Tambahkan identifier
                    console.log(`✗ Access denied: Authentication failed for ${packet.attributes['User-Name']}`);
                }
            } else {
                parameters.code = 'Access-Reject';
            }

            console.log('Final parameters before encode:', {
                code: parameters.code,
                identifier: parameters.identifier,
                secret: '***hidden***',
                attributes: parameters.attributes,
                hasAuthenticator: !!parameters.authenticator
            });

            console.log('parameters', parameters);
            var response = radius.encode_response(parameters);
        
            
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

// async function verifyUser(server, msg, rinfo) {
//     try {
//         var username, password, packet;
//         console.log(rinfo, 'ini masuk radius')
//         const getRadius = await VendorRadius.findOne({
//             where: {
//                 mikrotikIp: rinfo.address
//             },
//             include: {
//                 model: Vendor,
//                 required: true,
//                 where: {
//                     status: 1
//                 }
//             },
//             raw: true,
//             nest: true
//         })
//         if (getRadius) {
//             packet = radius.decode({
//                 packet: msg,
//                 secret: getRadius.secret.toString(),
//                 raw: true
//             });

//             console.log(packet, 'ini packet nya')
//             let parameters = {
//                 packet,
//                 code: null,
//                 secret: getRadius.secret.toString()
//             }

//             if (packet.code != 'Access-Request') {
//                 return;
//             }

//             username = packet.attributes['User-Name'];
//             password = packet.attributes?.['User-Password'] || null;

//             const cekMember = await AccountList.findOne({
//                 where: {
//                     username: username,
//                     vendorId: {
//                         [Op.like]: `%${getRadius.vendorId}%`
//                     }
//                 },
//                 include: [{
//                     model: VoucherGenerator,
//                     required: false
//                 }, {
//                     model: Member,
//                     required : false
//                 }],
//                 raw: true,
//                 nest: true
//             })

//             console.log(username,cekMember,getRadius, 'ini cek member')

//             if (cekMember) {
//                 if (packet.attributes?.['CHAP-Challenge'] && packet.attributes['CHAP-Password']) {
//                     const chapChallenge = Buffer.from(packet.attributes['CHAP-Challenge'], 'binary');
//                     const chapPassword = Buffer.from(packet.attributes['CHAP-Password'], 'binary');
//                     const ids = Buffer.from([chapPassword[0]]); // ID ada di byte pertama
//                     const receivedHash = chapPassword.slice(2); // Hash mulai dari byte kedua
//                     const userPassword = Buffer.from(cekMember.password || cekMember.username);
//                     const calculatedHash = crypto.createHash('md5')
//                         .update(Buffer.concat([ids, userPassword, chapChallenge]))
//                         .digest();
//                     console.log(receivedHash.equals(calculatedHash.slice(1)),'apakah ini benar')
//                     if (receivedHash.equals(calculatedHash.slice(1))) {
//                         password = cekMember.password
//                         if (cekMember.voucher_generator) {
//                             await AccountList.update({
//                                 status: 1
//                             }, {
//                                 where: {
//                                     id: cekMember.id
//                                 }
//                             })
//                         }
//                     }
//                 }

//                 if (cekMember.member && cekMember.member?.['memberType'] == 'ppoe') {
//                     const vendorId = Buffer.alloc(4);      // 4 byte vendor ID
//                     vendorId.writeUInt32BE(14988);         // 14988 = Mikrotik
//                     console.log('masuk ke member ppoe')
//                     const groupValue = Buffer.from(cekMember.profile.toString(), "utf8");
//                     const vendorType = Buffer.from([3]);   // 1 = Mikrotik-Group
//                     const vendorLen = Buffer.from([groupValue.length + 2]); // type(1)+len(1)+value
//                     const mikrotikGroupVsa = Buffer.concat([vendorId, vendorType, vendorLen, groupValue]);

//                     parameters['attributes'] = [
//                         ["User-Name", username],
//                         ["Service-Type", "Framed-User"],
//                         ["Framed-Protocol", "PPP"],
//                         ["Vendor-Specific", mikrotikGroupVsa],
//                     ];
//                 } else {
//                     parameters['attributes'] = [
//                         ["User-Name", username],
//                         ["Filter-Id", cekMember.profile.toString()],
//                     ];
//                 }

//                 if (username == cekMember.username && password == cekMember.password) {
//                     parameters.code = 'Access-Accept';
//                 } else {
//                     parameters.code = 'Access-Reject';
//                 }
//             } else {
//                 parameters.code = 'Access-Reject';
//             }
//             console.log('parameters', parameters)
//             var response = radius.encode_response(parameters);
//             console.log('Sending ' + parameters.code + ' for user ' + username);
//             server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
//                 if (err) {
//                     console.log('Error sending response to ', rinfo);
//                 }
//             });
//         } else {
//             packet = radius.decode({
//                 packet: msg,
//                 secret: 'x'
//             });
//             let parameters = {
//                 packet,
//                 code: 'Access-Reject',
//                 secret: 'x'
//             }
//             var response = radius.encode_response(parameters);
//             server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
//                 if (err) {
//                     console.log('Error sending response to ', rinfo);
//                 }
//             });
//         }
//         return true
//     } catch (error) {
//         console.error(`Error processing packet: ${error}`);
//         console.error(`Received raw packet:`, msg);
//     }
// }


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



// async function verifyUser(server, msg, rinfo) {
//     try {
//         var username, password, packet;
//         console.log('=== RADIUS Request Received ===');
//         console.log('Client IP:', rinfo.address);
//         console.log('Client Port:', rinfo.port);
//         console.log('Node.js Version:', process.version);
        
//         // Cari konfigurasi RADIUS berdasarkan IP client
//         const getRadius = await VendorRadius.findOne({
//             where: {
//                 mikrotikIp: rinfo.address
//             },
//             include: {
//                 model: Vendor,
//                 required: true,
//                 where: {
//                     status: 1
//                 }
//             },
//             raw: true,
//             nest: true
//         });
        
//         console.log('RADIUS Config Found:', !!getRadius);
        
//         if (!getRadius) {
//             console.error('❌ No RADIUS configuration found for IP:', rinfo.address);
            
//             // Kirim Access-Reject dengan secret dummy
//             try {
//                 packet = radius.decode({
//                     packet: msg,
//                     secret: 'dummy'
//                 });
                
//                 let parameters = {
//                     packet,
//                     code: 'Access-Reject',
//                     secret: 'dummy'
//                 };
                
//                 var response = radius.encode_response(parameters);
//                 server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
//                     if (err) {
//                         console.error('Error sending reject response:', err);
//                     }
//                 });
//             } catch (e) {
//                 console.error('Error sending reject for unknown client:', e.message);
//             }
            
//             return false;
//         }
        
//         // Validasi shared secret
//         if (!getRadius.secret || getRadius.secret.toString().trim() === '') {
//             console.error('❌ Empty shared secret for vendor ID:', getRadius.vendorId);
//             return false;
//         }
        
//         const sharedSecret = getRadius.secret.toString().trim();
//         console.log('Secret Length:', sharedSecret.length);
//         console.log('Secret Preview:', sharedSecret.substring(0, 3) + '***');
        
//         // Decode RADIUS packet dengan error handling
//         try {
//             packet = radius.decode({
//                 packet: msg,
//                 secret: sharedSecret,
//                 raw: true
//             });
            
//             console.log('✓ Packet decoded successfully');
//             console.log('Packet Code:', packet.code);
//             console.log('Packet Identifier:', packet.identifier);
            
//         } catch (decodeError) {
//             console.error('❌ DECODE ERROR:', decodeError.message);
//             console.error('Error Details:', {
//                 clientIp: rinfo.address,
//                 vendorId: getRadius.vendorId,
//                 secretLength: sharedSecret.length,
//                 errorType: decodeError.constructor.name
//             });
            
//             // Coba decode minimal untuk kirim reject
//             try {
//                 const rejectPacket = {
//                     code: 'Access-Request',
//                     identifier: msg[1],
//                     authenticator: msg.slice(4, 20),
//                     attributes: {}
//                 };
                
//                 const rejectParams = {
//                     packet: rejectPacket,
//                     code: 'Access-Reject',
//                     secret: sharedSecret
//                 };
                
//                 const response = radius.encode_response(rejectParams);
//                 server.send(response, 0, response.length, rinfo.port, rinfo.address);
//                 console.log('Sent Access-Reject due to decode error');
//             } catch (rejectError) {
//                 console.error('Failed to send reject response:', rejectError.message);
//             }
            
//             return false;
//         }
        
//         // Hanya proses Access-Request
//         if (packet.code !== 'Access-Request') {
//             console.log('⚠ Ignoring non-Access-Request packet:', packet.code);
//             return false;
//         }
        
//         // Ekstrak username dan password
//         username = packet.attributes['User-Name'];
//         password = packet.attributes?.['User-Password'] || null;
        
//         console.log('Username:', username);
//         console.log('Has Password:', !!password);
        
//         // Setup parameters untuk response
//         let parameters = {
//             packet,
//             code: null,
//             secret: sharedSecret
//         };
        
//         if (!username) {
//             console.error('❌ No username in request');
//             parameters.code = 'Access-Reject';
//             var response = radius.encode_response(parameters);
//             server.send(response, 0, response.length, rinfo.port, rinfo.address);
//             return false;
//         }
        
//         // Cari member di database
//         const cekMember = await AccountList.findOne({
//             where: {
//                 username: username,
//                 vendorId: {
//                     [Op.like]: `%${getRadius.vendorId}%`
//                 }
//             },
//             include: [{
//                 model: VoucherGenerator,
//                 required: false
//             }, {
//                 model: Member,
//                 required: false,
//             }],
//             raw: true,
//             nest: true
//         });
        
//         console.log('Member Found:', !!cekMember);
        
//         if (!cekMember) {
//             console.log('❌ User not found:', username);
//             parameters.code = 'Access-Reject';
//             parameters.attributes = [
//                 ["Reply-Message", "User not found"]
//             ];
//             var response = radius.encode_response(parameters);
//             console.log('Sending Access-Reject for user:', username);
//             server.send(response, 0, response.length, rinfo.port, rinfo.address);
//             return false;
//         }
        
//         console.log('Member Status:', cekMember.member?.status);
//         console.log('Member Type:', cekMember.member?.memberType);
//         console.log('Profile:', cekMember.profile);
//         console.log('Member Isolir:', cekMember.member?.isolir);
        
//         // Proses Authentication
//         let isAuthenticated = false;
//         const vendorAttrs = packet.attributes['Vendor-Specific'] || {};
        
//         // MS-CHAPv2 Authentication (prioritas tertinggi)
//         if (vendorAttrs['MS-CHAP2-Response']) {
//             console.log('🔐 Using MS-CHAPv2 authentication');
            
//             try {
//                 const msChapResponse = Buffer.isBuffer(vendorAttrs['MS-CHAP2-Response']) 
//                     ? vendorAttrs['MS-CHAP2-Response']
//                     : Buffer.from(vendorAttrs['MS-CHAP2-Response'], 'binary');
//                 const challenge = Buffer.isBuffer(vendorAttrs['MS-CHAP-Challenge'])
//                     ? vendorAttrs['MS-CHAP-Challenge']
//                     : Buffer.from(vendorAttrs['MS-CHAP-Challenge'], 'binary');
                
//                 console.log('MS-CHAP2-Response length:', msChapResponse.length);
//                 console.log('MS-CHAP-Challenge length:', challenge.length);
//                 console.log('MS-CHAP2-Response (hex):', msChapResponse.toString('hex'));
//                 console.log('MS-CHAP-Challenge (hex):', challenge.toString('hex'));
                
//                 // MS-CHAP2-Response format: Ident (1) + Flags (1) + Peer-Challenge (16) + Reserved (8) + NT-Response (24)
//                 const peerChallenge = msChapResponse.slice(2, 18);
//                 const ntResponse = msChapResponse.slice(26, 50);
                
//                 console.log('Peer-Challenge (hex):', peerChallenge.toString('hex'));
//                 console.log('NT-Response (hex):', ntResponse.toString('hex'));
                
//                 // Gunakan password atau username sebagai fallback
//                 const passwordToUse = cekMember.password || cekMember.username;
//                 console.log('Using password/username for auth');
                
//                 isAuthenticated = verifyMSChapV2(
//                     passwordToUse,
//                     challenge,
//                     peerChallenge,
//                     ntResponse,
//                     username
//                 );
                
//                 if (isAuthenticated) {
//                     console.log('✅ MS-CHAPv2 authentication successful');
                    
//                     // Generate MS-CHAP2-Success untuk response
//                     const authResponse = generateAuthenticatorResponse(
//                         passwordToUse,
//                         ntResponse,
//                         peerChallenge,
//                         challenge,
//                         username
//                     );
                    
//                     const ident = msChapResponse[0];
//                     const successMessage = `S=${authResponse.toString('hex').toUpperCase()}`;
//                     const msChap2Success = Buffer.concat([
//                         Buffer.from([ident]),
//                         Buffer.from(successMessage, 'utf8')
//                     ]);
                    
//                     console.log('MS-CHAP2-Success generated:', msChap2Success.toString('hex'));
                    
//                     // Tambahkan MS-CHAP2-Success sebagai Vendor-Specific attribute
//                     const vendorId = Buffer.alloc(4);
//                     vendorId.writeUInt32BE(311); // Microsoft vendor ID
                    
//                     const vendorType = Buffer.from([26]); // MS-CHAP2-Success type
//                     const vendorLen = Buffer.from([msChap2Success.length + 2]);
//                     const msChap2SuccessVsa = Buffer.concat([vendorId, vendorType, vendorLen, msChap2Success]);
                    
//                     parameters['msChap2SuccessVsa'] = msChap2SuccessVsa;
//                 } else {
//                     console.log('❌ MS-CHAPv2 authentication failed');
//                 }
//             } catch (mschapError) {
//                 console.error('❌ Error in MS-CHAPv2 authentication:', mschapError.message);
//                 console.error('Stack:', mschapError.stack);
//                 isAuthenticated = false;
//             }
//         }
//         // MS-CHAP Authentication
//         else if (vendorAttrs['MS-CHAP-Response']) {
//             console.log('🔐 Using MS-CHAP authentication');
            
//             try {
//                 const msChapResponse = Buffer.isBuffer(vendorAttrs['MS-CHAP-Response'])
//                     ? vendorAttrs['MS-CHAP-Response']
//                     : Buffer.from(vendorAttrs['MS-CHAP-Response'], 'binary');
//                 const challenge = Buffer.isBuffer(vendorAttrs['MS-CHAP-Challenge'])
//                     ? vendorAttrs['MS-CHAP-Challenge']
//                     : Buffer.from(vendorAttrs['MS-CHAP-Challenge'], 'binary');
                
//                 console.log('MS-CHAP-Response length:', msChapResponse.length);
//                 console.log('MS-CHAP-Challenge length:', challenge.length);
                
//                 // MS-CHAP-Response format: Ident (1) + Flags (1) + LM-Response (24) + NT-Response (24)
//                 const ntResponse = msChapResponse.slice(26, 50);
                
//                 const passwordToUse = cekMember.password || cekMember.username;
                
//                 isAuthenticated = verifyMSChap(
//                     passwordToUse,
//                     challenge,
//                     ntResponse
//                 );
                
//                 console.log(isAuthenticated ? '✅ MS-CHAP authentication successful' : '❌ MS-CHAP authentication failed');
//             } catch (mschapError) {
//                 console.error('❌ Error in MS-CHAP authentication:', mschapError.message);
//                 console.error('Stack:', mschapError.stack);
//                 isAuthenticated = false;
//             }
//         }
//         // CHAP Authentication
//         else if (packet.attributes?.['CHAP-Challenge'] && packet.attributes['CHAP-Password']) {
//             console.log('🔐 Using CHAP authentication');
            
//             try {
//                 const passwordToUse = cekMember.password || cekMember.username;
                
//                 isAuthenticated = verifyChap(
//                     passwordToUse,
//                     packet.attributes['CHAP-Password'],
//                     packet.attributes['CHAP-Challenge']
//                 );
                
//                 console.log(isAuthenticated ? '✅ CHAP authentication successful' : '❌ CHAP authentication failed');
//             } catch (chapError) {
//                 console.error('❌ Error in CHAP authentication:', chapError.message);
//                 console.error('Stack:', chapError.stack);
//                 isAuthenticated = false;
//             }
//         }
//         // PAP Authentication (fallback)
//         else if (password) {
//             console.log('🔐 Using PAP authentication');
//             isAuthenticated = (password === cekMember.password);
//             console.log(isAuthenticated ? '✅ PAP authentication successful' : '❌ PAP authentication failed');
//         } else {
//             console.log('❌ No authentication method found');
//         }
        
//         console.log('Final Authentication Result:', isAuthenticated);
        
//         // Update status untuk voucher generator
//         if (isAuthenticated && cekMember.voucher_generator) {
//             try {
//                 await AccountList.update({
//                     status: 1
//                 }, {
//                     where: {
//                         id: cekMember.id
//                     }
//                 });
//                 console.log('✓ Updated voucher generator status');
//             } catch (updateError) {
//                 console.error('Error updating voucher status:', updateError.message);
//             }
//         }
        
//         // Setup attributes berdasarkan member type
//         if (cekMember.member && cekMember.member?.['memberType'] === 'ppoe') {
//             console.log('Setting up PPPoE attributes');
            
//             let profiles = cekMember.member.isolir ? "SUSPEND" : cekMember.profile.toString();
//             console.log('Profile:', profiles);
            
//             const vendorId = Buffer.alloc(4);
//             vendorId.writeUInt32BE(14988); // MikroTik vendor ID
            
//             const groupValue = Buffer.from(profiles, "utf8");
//             const vendorType = Buffer.from([3]); // Mikrotik-Group
//             const vendorLen = Buffer.from([groupValue.length + 2]);
//             const mikrotikGroupVsa = Buffer.concat([vendorId, vendorType, vendorLen, groupValue]);

//             parameters['attributes'] = [
//                 ["User-Name", username],
//                 ["Service-Type", "Framed-User"],
//                 ["Framed-Protocol", "PPP"],
//                 ["Vendor-Specific", mikrotikGroupVsa],
//             ];
            
//             // Tambahkan MS-CHAP2-Success jika ada
//             if (parameters['msChap2SuccessVsa']) {
//                 parameters['attributes'].push(["Vendor-Specific", parameters['msChap2SuccessVsa']]);
//             }
//         } else {
//             console.log('Setting up Hotspot attributes');
            
//             parameters['attributes'] = [
//                 ["User-Name", username],
//                 ["Filter-Id", cekMember.profile.toString()],
//             ];
            
//             // Tambahkan MS-CHAP2-Success jika ada
//             if (parameters['msChap2SuccessVsa']) {
//                 parameters['attributes'].push(["Vendor-Specific", parameters['msChap2SuccessVsa']]);
//             }
//         }
        
//         // Set response code
//         if (isAuthenticated && cekMember.member?.status === 1) {
//             parameters.code = 'Access-Accept';
//             console.log('✅ Sending Access-Accept');
//         } else {
//             parameters.code = 'Access-Reject';
//             const rejectReason = !isAuthenticated ? 'Invalid credentials' : 'Member inactive';
//             parameters.attributes = parameters.attributes || [];
//             parameters.attributes.push(["Reply-Message", rejectReason]);
//             console.log('❌ Sending Access-Reject:', rejectReason);
//         }
        
//         // Encode dan kirim response
//         try {
//             var response = radius.encode_response(parameters);
//             console.log('Response packet size:', response.length, 'bytes');
            
//             server.send(response, 0, response.length, rinfo.port, rinfo.address, function (err, bytes) {
//                 if (err) {
//                     console.error('❌ Error sending response:', err);
//                 } else {
//                     console.log('✅ Response sent successfully:', bytes, 'bytes');
//                 }
//             });
//         } catch (encodeError) {
//             console.error('❌ Error encoding response:', encodeError.message);
//             return false;
//         }
        
//         console.log('=== Request Processing Complete ===\n');
//         return true;
        
//     } catch (error) {
//         console.error('❌❌❌ CRITICAL ERROR ❌❌❌');
//         console.error('Error Message:', error.message);
//         console.error('Error Stack:', error.stack);
//         console.error('Client IP:', rinfo.address);
//         console.error('Received raw packet length:', msg.length);
//         console.error('Received raw packet (hex):', msg.toString('hex'));
        
//         // Coba kirim reject sebagai fallback
//         try {
//             const emergencyPacket = {
//                 code: 'Access-Request',
//                 identifier: msg[1] || 0,
//                 authenticator: msg.slice(4, 20),
//                 attributes: {}
//             };
            
//             const emergencyParams = {
//                 packet: emergencyPacket,
//                 code: 'Access-Reject',
//                 secret: 'emergency'
//             };
            
//             const response = radius.encode_response(emergencyParams);
//             server.send(response, 0, response.length, rinfo.port, rinfo.address);
//             console.log('Sent emergency Access-Reject');
//         } catch (emergencyError) {
//             console.error('Failed to send emergency reject:', emergencyError.message);
//         }
        
//         return false;
//     }
// }