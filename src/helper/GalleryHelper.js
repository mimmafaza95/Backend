import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Upload a file to the dedicated gallery project
 * @param {string} filePath - Path to the local file (tempFilePath from express-fileupload)
 * @param {string} originalName - Original name of the file
 * @returns {Promise<{success: boolean, url: string, message: string}>}
 */
export const uploadToGallery = async (filePath, originalName, mimetype = null) => {
  try {
    const form = new FormData();
    
    // Determine mimetype based on extension OR use provided mimetype
    const ext = path.extname(originalName).toLowerCase();
    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.pdf': 'application/pdf',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };
    
    // Use provided mimetype if available, otherwise try to infer from extension
    let contentType = mimetype || mimeMap[ext];
    
    // Special case for "blob" filenames or unknown extensions
    if (!contentType || contentType === 'application/octet-stream') {
        if (originalName === 'blob' && mimetype) {
            contentType = mimetype;
        } else {
            contentType = 'application/octet-stream';
        }
    }

    form.append('file', fs.createReadStream(filePath), {
      filename: originalName === 'blob' ? `upload-${Date.now()}.png` : originalName,
      contentType: contentType
    });

    const response = await axios.post(process.env.GALLERY_API_URL, form, {
      headers: {
        ...form.getHeaders(),
        'x-api-key': process.env.GALLERY_API_KEY,
      },
      // Important to allow larger files
      maxContentLength: Infinity,
      maxBodyLength: Infinity
    });

    if (response.data.success) {
      return {
        success: true,
        url: response.data.data.url,
        message: 'File uploaded successfully to gallery',
      };
    } else {
      throw new Error(response.data.message || 'Gallery upload failed');
    }
  } catch (error) {
    console.error('Gallery Helper Error:', error.response?.data || error.message);
    return {
      success: false,
      message: error.response?.data?.message || error.message,
    };
  }
};

/**
 * Delete a file from the dedicated gallery project
 * @param {string} fileUrl - The full public URL of the file
 * @returns {Promise<{success: boolean, message: string}>}
 */
export const deleteFromGallery = async (fileUrl) => {
  try {
    if (!fileUrl) return { success: false, message: 'No URL provided' };

    // Extract path after /uploads/ to support subdirectories
    let filePathPart = '';
    if (fileUrl.includes('/uploads/')) {
       filePathPart = fileUrl.split('/uploads/')[1];
    } else {
       // Fallback for flat filenames
       const parts = fileUrl.split('/');
       filePathPart = parts[parts.length - 1];
    }

    if (!filePathPart) throw new Error('Could not extract filename from URL');

    // Use query parameter instead of path parameter to safely handle subdirectories
    const deleteUrl = `${process.env.GALLERY_DELETE_URL}?filename=${encodeURIComponent(filePathPart)}`;

    const response = await axios.delete(deleteUrl, {
      headers: {
        'x-api-key': process.env.GALLERY_API_KEY,
      },
    });

    return response.data;
  } catch (error) {
    console.log(error)
    console.log('Gallery Delete Helper Error:', error.response?.data || error.message);
    return {
      success: false,
      message: error.response?.data?.message || error.message,
    };
  }
};
