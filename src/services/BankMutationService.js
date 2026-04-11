import imaps from 'imap-simple';
import { simpleParser } from 'mailparser';
import BankMutation from '../models/BankMutation.js';
import EmailInbox from '../models/EmailInbox.js';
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

        const imapPassword = smtpConfig.authType === 'google'
            ? String(accessToken || '')
            : String(decryptData(smtpConfig.password) || '');
        
        // Validate and get IMAP host with proper fallback
        let imapHost;
        if (smtpConfig.authType === 'google') {
            imapHost = 'imap.gmail.com';
        } else {
            const decryptedHost = decryptData(smtpConfig.imapHost || smtpConfig.host);
            imapHost = String(decryptedHost || '').trim();
            if (!imapHost) {
                throw new Error('IMAP host tidak ditemukan atau tidak valid. Silakan periksa konfigurasi SMTP.');
            }
        }
        
        // Validate and get IMAP port with proper fallback
        let imapPort;
        if (smtpConfig.authType === 'google') {
            imapPort = 993;
        } else {
            const decryptedPort = decryptData(smtpConfig.imapPort || smtpConfig.port);
            imapPort = parseInt(decryptedPort) || 993;
        }

        const config = {
            imap: {
                user: String(smtpConfig.email || ''),
                password: imapPassword,
                host: imapHost,
                port: imapPort,
                tls: true,
                tlsOptions: { rejectUnauthorized: false },
                authTimeout: 10000,
                xoauth2: smtpConfig.authType === 'google' 
                    ? Buffer.from(`user=${smtpConfig.email}\x01auth=Bearer ${accessToken}\x01\x01`).toString('base64')
                    : undefined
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

            // 1. Search for messages (Fast headers only)
            const searchResults = await connection.search(searchCriteria);
            
            // 2. Extract UIDs and limit to last 50
            const targetUids = searchResults.slice(-50).map(m => m.attributes.uid);
            
            if (targetUids.length === 0) {
                connection.end();
                return [];
            }

            // 3. Fetch full data only for the target UIDs (using search with UID criteria)
            const messages = await connection.search([['UID', targetUids.join(',')]], fetchOptions);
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
                    
                    const [record, created] = await BankMutation.findOrCreate({
                        where: { reference: mutation.reference },
                        defaults: mutation
                    });

                    if (created) processedMutations.push(record);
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
     * Known bank sender patterns (email domain / keyword -> bank name)
     */
    static BANK_PATTERNS = [
        // BCA
        { patterns: ['bca.co.id', 'klikbca'], name: 'BCA' },
        // Mandiri
        { patterns: ['bankmandiri.co.id', 'mandiricare', 'livin.mandiri'], name: 'Mandiri' },
        // BNI
        { patterns: ['bni.co.id', 'bni_notification', 'ibanking.bni'], name: 'BNI' },
        // BRI
        { patterns: ['bri.co.id', 'brivoice', 'brimo', 'bank bri'], name: 'BRI' },
        // BSI
        { patterns: ['bankbsi.co.id', 'bsi.co.id'], name: 'BSI' },
        // CIMB Niaga
        { patterns: ['cimbniaga.co.id', 'octo.cimbniaga'], name: 'CIMB Niaga' },
        // Permata
        { patterns: ['permatabank.com', 'permatanet'], name: 'Permata' },
        // BTN
        { patterns: ['btn.co.id'], name: 'BTN' },
        // Danamon
        { patterns: ['danamon.co.id'], name: 'Danamon' },
        // Jago
        { patterns: ['jago.com', 'bankjago'], name: 'Jago' },
        // BTPN / Jenius
        { patterns: ['btpn.com', 'jenius.com'], name: 'Jenius/BTPN' },
        // BCA Digital / Blu
        { patterns: ['blu.bca.co.id', 'bcadigital'], name: 'BCA Digital' },
        // E-Wallets
        { patterns: ['ovo.id'], name: 'OVO' },
        { patterns: ['gopay', 'gojek'], name: 'GoPay' },
        { patterns: ['dana.id'], name: 'DANA' },
        { patterns: ['flip.id'], name: 'Flip' },
        // Common Keywords for any bank (backup)
        { patterns: ['transfer', 'mutation', 'mutasi', 'nominal', 'rekening', 'dana','pemindahan'], name: 'Bank/Finansial' },
    ];

    /**
     * Detect bank name from sender email
     * @param {string} fromEmail 
     * @param {string} subject 
     * @returns {string|null} Bank name or null
     */
    static detectBank(fromEmail, subject = '') {
        const text = `${fromEmail} ${subject}`.toLowerCase();
        for (const bank of this.BANK_PATTERNS) {
            for (const pattern of bank.patterns) {
                if (text.includes(pattern.toLowerCase())) {
                    return bank.name;
                }
            }
        }
        return null;
    }

    /**
     * Sync inbox emails from IMAP to database (only bank-related)
     * @param {Object} smtpConfig - VendorSmtp model instance
     * @param {number} limit - Max emails to fetch from IMAP
     * @returns {Object} { newCount, totalFetched, skippedCount }
     */
    static async syncInbox(smtpConfig, limit = 100) {
        let accessToken = decryptData(smtpConfig.accessToken);

        if (smtpConfig.authType === 'google' && smtpConfig.expiryDate && Date.now() > (Number(smtpConfig.expiryDate) - 60000)) {
            try {
                accessToken = await this.refreshGoogleToken(smtpConfig);
            } catch (err) {
                console.error('Failed to refresh Google token:', err);
            }
        }

        const imapPassword = smtpConfig.authType === 'google'
            ? String(accessToken || '')
            : String(decryptData(smtpConfig.password) || '');
        
        // Validate and get IMAP host with proper fallback
        let imapHost;
        if (smtpConfig.authType === 'google') {
            imapHost = 'imap.gmail.com';
        } else {
            const decryptedHost = decryptData(smtpConfig.imapHost || smtpConfig.host);
            imapHost = String(decryptedHost || '').trim();
            if (!imapHost) {
                throw new Error('IMAP host tidak ditemukan atau tidak valid. Silakan periksa konfigurasi SMTP.');
            }
        }
        
        // Validate and get IMAP port with proper fallback
        let imapPort;
        if (smtpConfig.authType === 'google') {
            imapPort = 993;
        } else {
            const decryptedPort = decryptData(smtpConfig.imapPort || smtpConfig.port);
            imapPort = parseInt(decryptedPort) || 993;
        }

        const config = {
            imap: {
                user: String(smtpConfig.email || ''),
                password: imapPassword,
                host: imapHost,
                port: imapPort,
                tls: true,
                tlsOptions: { rejectUnauthorized: false },
                authTimeout: 10000,
                xoauth2: smtpConfig.authType === 'google' 
                    ? Buffer.from(`user=${smtpConfig.email}\x01auth=Bearer ${accessToken}\x01\x01`).toString('base64')
                    : undefined
            }
        };

        try {
            const connection = await imaps.connect(config);
            const box = await connection.openBox('INBOX');

            const fetchOptions = {
                bodies: ['HEADER', 'TEXT', ''],
                struct: true,
                markSeen: false
            };

            // Get the last N messages using sequence numbers (Very fast)
            const totalMessages = box.messages.total;
            const startSeq = Math.max(1, totalMessages - limit + 1);
            const searchCriteria = [`${startSeq}:${totalMessages}`];
            const messages = await connection.search(searchCriteria, fetchOptions);

            let newCount = 0;
            let skippedCount = 0;

            // Sort results descending (newest first)
            const sortedMessages = messages.sort((a, b) => b.attributes.uid - a.attributes.uid);

            for (const item of sortedMessages) {
                const imapUid = item.attributes.uid;

                // Skip if already saved
                const exists = await EmailInbox.findOne({
                    where: { smtpId: smtpConfig.id, uid: imapUid }
                });
                if (exists) continue;

                const all = item.parts.find(part => part.which === '');
                if (!all || !all.body) {
                    console.log(`[Sync] Warning: No body found for UID ${imapUid}`);
                    continue;
                }

                const mail = await simpleParser(all.body);
                const fromEmail = mail.from?.text || 'Unknown';
                const subject = mail.subject || '(No Subject)';

                const bankName = this.detectBank(fromEmail, subject);
                
                if (!bankName) {
                    // console.log(`[Sync] Skipping: [${fromEmail}] ${subject}`);
                    skippedCount++;
                    continue;
                }

                console.log(`[Sync] Saving bank email: [${bankName}] ${subject}`);

                await EmailInbox.create({
                    userId: smtpConfig.userId,
                    smtpId: smtpConfig.id,
                    uid: imapUid,
                    fromEmail,
                    bankName,
                    subject,
                    body: mail.html || mail.textAsHtml || mail.text || '',
                    emailDate: mail.date || item.attributes.date || new Date(),
                });

                newCount++;
            }

            connection.end();
            return { newCount, totalFetched: messages.length, skippedCount };
        } catch (error) {
            console.error('IMAP Sync Inbox Error:', error);
            throw error;
        }
    }

    /**
     * Fetch mutations from MutasiBank API
     * @param {string} apiKey - MutasiBank API key
     * @param {Object} options - Query options (bank_id, date_from, date_to, etc)
     */
    static async fetchFromApi(apiKey, options = {}) {
        const axios = (await import('axios')).default;
        
        const baseUrl = process.env.MUTASIBANK_API_URL || 'https://app.mutasibank.co.id/api/v1';
        
        const params = new URLSearchParams();
        if (options.bankId) params.append('bank_id', options.bankId);
        if (options.dateFrom) params.append('date_from', options.dateFrom);
        if (options.dateTo) params.append('date_to', options.dateTo);
        if (options.page) params.append('page', options.page);
        if (options.limit) params.append('limit', options.limit);

        const url = `${baseUrl}/mutation?${params.toString()}`;

        try {
            const response = await axios.get(url, {
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: 30000
            });

            return response.data;
        } catch (error) {
            console.error('MutasiBank API Error:', error.response?.data || error.message);
            throw error;
        }
    }

    /**
     * Get list of connected bank accounts from MutasiBank
     */
    static async getBankAccounts(apiKey) {
        const axios = (await import('axios')).default;
        
        const baseUrl = process.env.MUTASIBANK_API_URL || 'https://app.mutasibank.co.id/api/v1';
        
        try {
            const response = await axios.get(`${baseUrl}/banks`, {
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: 30000
            });

            return response.data;
        } catch (error) {
            console.error('MutasiBank Banks API Error:', error.response?.data || error.message);
            throw error;
        }
    }
}

export default BankMutationService;

