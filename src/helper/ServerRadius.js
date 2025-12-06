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
                    required: false,

                }],
                raw: true,
                nest: true
            })

            console.log(username, cekMember, getRadius, 'ini cek member')

            if (cekMember) {
                if (packet.attributes?.['CHAP-Challenge'] && packet.attributes['CHAP-Password']) {
                    const valid = verifyChap(cekMember.password, packet.attributes['CHAP-Password'], packet.attributes?.['CHAP-Challenge'])
                    console.log(valid, 'ini valid')
                }

                password = cekMember.password
                if (packet.attributes?.['CHAP-Challenge'] && packet.attributes['CHAP-Password']) {
                    const chapChallenge = Buffer.from(packet.attributes['CHAP-Challenge'], 'binary');
                    const chapPassword = Buffer.from(packet.attributes['CHAP-Password'], 'binary');
                    const ids = Buffer.from([chapPassword[0]]); // ID ada di byte pertama
                    const receivedHash = chapPassword.slice(2); // Hash mulai dari byte kedua
                    const userPassword = Buffer.from(cekMember.password || cekMember.username);
                    const calculatedHash = crypto.createHash('md5')
                        .update(Buffer.concat([ids, userPassword, chapChallenge]))
                        .digest();
                    console.log(receivedHash.equals(calculatedHash.slice(1)), 'apakah ini benar')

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
                    let profiles = cekMember.member.isolir ? "SUSPEND" : cekMember.profile.toString()
                    const vendorId = Buffer.alloc(4);      // 4 byte vendor ID
                    vendorId.writeUInt32BE(14988);         // 14988 = Mikrotik
                    console.log('masuk ke member ppoe')
                    const groupValue = Buffer.from(profiles, "utf8");
                    const vendorType = Buffer.from([3]);   // 1 = Mikrotik-Group
                    const vendorLen = Buffer.from([groupValue.length + 2]); // type(1)+len(1)+value
                    const mikrotikGroupVsa = Buffer.concat([vendorId, vendorType, vendorLen, groupValue]);

                    // const vendorId = Buffer.alloc(4);
                    // vendorId.writeUInt32BE(14988);  // MikroTik vendor ID

                    // // Tentukan Mikrotik-Group (Vendor-Type = 3)
                    // const vendorType = Buffer.from([3]);

                    // // Value = nama profile, misal "SUSPEND" atau "UNLIMITED"
                    // const groupValue = Buffer.from(profiles, "utf8");

                    // // Vendor-Length = value length + 2 (type + length)
                    // const vendorLength = Buffer.from([groupValue.length + 2]);

                    // // Payload VSA
                    // const vendorPayload = Buffer.concat([vendorId, vendorType, vendorLength, groupValue]);

                    // // Sekarang buat ATTRIBUTE TYPE=26 RADIUS
                    // const radiusVSALength = Buffer.from([vendorPayload.length + 2]);  // +2 untuk type+length

                    // const radiusVSA = Buffer.concat([
                    //     Buffer.from([26]),          // RADIUS Type 26 (Vendor-Specific)
                    //     radiusVSALength,            // Total Length
                    //     vendorPayload               // Isi VSA
                    // ]);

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

                if (username == cekMember.username && password == cekMember.password && cekMember.member.status == 1) {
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



function verifyChap(userPassword, chapPassword, chapChallenge) {
    if (!chapPassword || chapPassword.length !== 17) {
        console.log("CHAP-Password length invalid:", chapPassword?.length, chapPassword);
        return false;
    }

    const chapId = chapPassword[0];
    const receivedHash = chapPassword.slice(1);

    const crypto = require("crypto");
    const calc = crypto.createHash("md5");

    calc.update(Buffer.from([chapId]));
    calc.update(Buffer.from(userPassword)); // plain password
    calc.update(chapChallenge);

    const calcHash = calc.digest();

    console.log("received:", receivedHash.toString("hex"));
    console.log("calculated:", calcHash.toString("hex"));

    return receivedHash.equals(calcHash);
}

