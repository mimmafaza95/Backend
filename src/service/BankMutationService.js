import imaps from 'imap-simple';
import { simpleParser } from 'mailparser';
import BankMutation from '../models/BankMutation.js';
import { decryptData, encryptData } from '../helper/HelperAll.js';
import { Op } from 'sequelize';
import pkg from "googleapis";
const { google } = pkg;

class BankMutationService {
    /**
     * Refresh Google OAuth2 Token
     */
    static async refreshGoogleToken(smtpConfig) {
        const oauth2Client = new google.auth.OAuth2(
            process.env.APP_GOOGLE_CLIENT_ID,
            process.env.APP_GOOGLE_CLIENT_SECRET
        );

        oauth2Client.setCredentials({
            refresh_token: decryptData(smtpConfig.refreshToken)
        });

        const { credentials } = await oauth2Client.refreshAccessToken();
        
        // Update DB
        await smtpConfig.update({
            accessToken: encryptData(credentials.access_token),
            expiryDate: credentials.expiry_date
        });

        return credentials.access_token;
    }

    /**
     * Fetch and process mutations from email
     * @param {Object} smtpConfig - VendorSmtp model instance
     */
    static async syncMutations(smtpConfig) {
        let accessToken = decryptData(smtpConfig.accessToken);
        
        // Refresh token if Google and expired
        if (smtpConfig.authType === 'google' && smtpConfig.expiryDate && Date.now() > (Number(smtpConfig.expiryDate) - 60000)) {
            try {
                const refreshed = await this.refreshGoogleToken(smtpConfig);
                accessToken = refreshed;
            } catch (err) {
                console.error('Failed to refresh Google token:', err);
                throw new Error('Sesi Google berakhir, silakan login ulang di menu SMTP');
            }
        }

        const config = {
            imap: {
                user: smtpConfig.email,
                password: smtpConfig.authType === 'google' ? accessToken : decryptData(smtpConfig.password),
                host: smtpConfig.authType === 'google' ? 'imap.gmail.com' : decryptData(smtpConfig.imapHost || smtpConfig.host),
                port: smtpConfig.authType === 'google' ? 993 : parseInt(decryptData(smtpConfig.imapPort || smtpConfig.port)),
                tls: true,
                authTimeout: 10000,
                xoauth2: smtpConfig.authType === 'google' ? true : false
            }
        };

        try {
            const connection = await imaps.connect(config);
            await connection.openBox('INBOX');

            // Search for unread emails or emails within last 3 days
            const delay = 3 * 24 * 3600 * 1000;
            const yesterday = new Date(Date.now() - delay).toISOString();
            const searchCriteria = [
                ['SINCE', yesterday]
            ];
            const fetchOptions = {
                bodies: ['HEADER', 'TEXT', ''],
                markSeen: false
            };

            const messages = await connection.search(searchCriteria, fetchOptions);
            const processedMutations = [];

            for (const item of messages) {
                const all = item.parts.find(part => part.which === '');
                const id = item.attributes.uid;
                const idHeader = "IMAP-" + id;

                const mail = await simpleParser(all.body);
                const mutation = this.parseEmail(mail);

                if (mutation) {
                    mutation.userId = smtpConfig.userId;
                    mutation.reference = mutation.reference || idHeader;
                    
                    // Save to DB if not exists
                    const [record, created] = await BankMutation.findOrCreate({
                        where: { reference: mutation.reference },
                        defaults: mutation
                    });

                    if (created) {
                        processedMutations.push(record);
                    }
                }
            }

            connection.end();
            return processedMutations;
        } catch (error) {
            console.error('IMAP Sync Error:', error);
            throw error;
        }
    }

    /**
     * Parse email content based on bank sender
     */
    static parseEmail(mail) {
        const from = mail.from?.text?.toLowerCase() || '';
        const subject = mail.subject || '';
        const body = mail.text || mail.html || '';

        // 1. BCA
        if (from.includes('e-statement@bca.co.id') || subject.toLowerCase().includes('notifikasi transaksi')) {
            return this.parseBCA(body, subject);
        }

        // 2. Mandiri
        if (from.includes('mandiricare@bankmandiri.co.id')) {
            return this.parseMandiri(body);
        }

        // 3. BNI
        if (from.includes('bni_notification@bni.co.id')) {
            return this.parseBNI(body);
        }

        return null;
    }

    static parseBCA(body, subject) {
        // Regex patterns for BCA
        // Amount: IDR 100,000.00
        const amountMatch = body.match(/IDR\s*([\d,.]+)/i) || body.match(/Jumlah\s*:\s*([\d,.]+)/i);
        // Date: 11/04/26
        const dateMatch = body.match(/Tanggal\s*:\s*([\d/]+)/i) || body.match(/Date\s*:\s*([\d/]+)/i);
        // Remark: TRANSFER FROM MR X
        const remarkMatch = body.match(/Keterangan\s*:\s*(.*)/i) || body.match(/Remark\s*:\s*(.*)/i);

        if (!amountMatch) return null;

        const amountStr = amountMatch[1].replace(/,/g, '');
        const amount = parseFloat(amountStr);
        
        return {
            bankName: 'BCA',
            amount: amount,
            mutationDate: dateMatch ? new Date(dateMatch[1]) : new Date(),
            description: remarkMatch ? remarkMatch[1].trim() : subject,
            type: 'CR' // Usually these are credit notifications
        };
    }

    static parseMandiri(body) {
        const amountMatch = body.match(/Nominal\s*:\s*IDR\s*([\d,.]+)/i);
        const dateMatch = body.match(/Tanggal\s*:\s*([\d-\w]+)/i);
        const descMatch = body.match(/Keterangan\s*:\s*(.*)/i);

        if (!amountMatch) return null;

        return {
            bankName: 'MANDIRI',
            amount: parseFloat(amountMatch[1].replace(/,/g, '')),
            mutationDate: dateMatch ? new Date(dateMatch[1]) : new Date(),
            description: descMatch ? descMatch[1].trim() : 'Transfer Mandiri',
            type: 'CR'
        };
    }

    static parseBNI(body) {
        const amountMatch = body.match(/Nominal\s*:\s*Rp\.\s*([\d,.]+)/i);
        if (!amountMatch) return null;

        return {
            bankName: 'BNI',
            amount: parseFloat(amountMatch[1].replace(/,/g, '')),
            mutationDate: new Date(),
            description: 'Transfer BNI',
            type: 'CR'
        };
    }
    /**
     * Get raw inbox list for preview
     */
    static async getRawInbox(smtpConfig, limit = 20) {
        let accessToken = decryptData(smtpConfig.accessToken);
        
        if (smtpConfig.authType === 'google' && smtpConfig.expiryDate && Date.now() > (Number(smtpConfig.expiryDate) - 60000)) {
            try {
                accessToken = await this.refreshGoogleToken(smtpConfig);
            } catch (err) {
                console.error('Failed to refresh Google token:', err);
            }
        }

        const config = {
            imap: {
                user: smtpConfig.email,
                password: smtpConfig.authType === 'google' ? accessToken : decryptData(smtpConfig.password),
                host: smtpConfig.authType === 'google' ? 'imap.gmail.com' : decryptData(smtpConfig.imapHost || smtpConfig.host),
                port: smtpConfig.authType === 'google' ? 993 : parseInt(decryptData(smtpConfig.imapPort || smtpConfig.port)),
                tls: true,
                authTimeout: 10000,
                xoauth2: smtpConfig.authType === 'google' ? true : false
            }
        };

        try {
            const connection = await imaps.connect(config);
            await connection.openBox('INBOX');

            const fetchOptions = {
                bodies: ['HEADER', 'TEXT', ''],
                struct: true,
                markSeen: false
            };

            const messages = await connection.search(['ALL'], fetchOptions);
            const results = [];

            // Get last N messages
            const slicedMessages = messages.slice(-limit).reverse();

            for (const item of slicedMessages) {
                const all = item.parts.find(part => part.which === '');
                const mail = await simpleParser(all.body);
                
                results.push({
                    uid: item.attributes.uid,
                    from: mail.from?.text || 'Unknown',
                    subject: mail.subject || '(No Subject)',
                    date: mail.date || item.attributes.date,
                    body: mail.html || mail.textAsHtml || mail.text || ''
                });
            }

            connection.end();
            return results;
        } catch (error) {
            console.error('IMAP Inbox Error:', error);
            throw error;
        }
    }
}

export default BankMutationService;
