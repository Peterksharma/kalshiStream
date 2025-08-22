import fs from 'fs';
import crypto from 'crypto';
import { config } from '../config/config.js';
import logger from './logger.js';

/**
 * Loads the RSA private key from the specified file path
 * @param {string} keyPath - Path to the private key file
 * @returns {string} - The private key content
 */
export function loadPrivateKey(keyPath = config.kalshi.privateKeyPath) {
  try {
    const privateKey = fs.readFileSync(keyPath, 'utf8');
    logger.info('Private key loaded successfully');
    return privateKey;
  } catch (error) {
    logger.error('Failed to load private key', { error: error.message, keyPath });
    throw new Error(`Failed to load private key: ${error.message}`);
  }
}

/**
 * Signs text with RSA private key using PSS padding
 * @param {string} privateKeyPem - The private key in PEM format
 * @param {string} text - The text to sign
 * @returns {string} - Base64 encoded signature
 */
export function signPssText(privateKeyPem, text) {
  try {
    const sign = crypto.createSign('RSA-SHA256');
    sign.update(text);
    sign.end();

    const signature = sign.sign({
      key: privateKeyPem,
      padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
      saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST,
    });

    return signature.toString('base64');
  } catch (error) {
    logger.error('Failed to sign text', { error: error.message, text });
    throw new Error(`RSA signing failed: ${error.message}`);
  }
}

/**
 * Generates the required headers for Kalshi API requests
 * @param {string} method - HTTP method (GET, POST, PUT, DELETE)
 * @param {string} path - API endpoint path
 * @returns {Object} - Headers object with authentication
 */
export function generateAuthHeaders(method, path) {
  try {
    const privateKey = loadPrivateKey();
    const timestamp = Date.now().toString();
    const msgString = timestamp + method + path;
    const signature = signPssText(privateKey, msgString);

    const headers = {
      'KALSHI-ACCESS-KEY': config.kalshi.apiKeyId,
      'KALSHI-ACCESS-SIGNATURE': signature,
      'KALSHI-ACCESS-TIMESTAMP': timestamp,
      'Content-Type': 'application/json'
    };

    logger.debug('Auth headers generated', { method, path, timestamp });
    return headers;
  } catch (error) {
    logger.error('Failed to generate auth headers', { error: error.message, method, path });
    throw error;
  }
}

/**
 * Validates the current API key configuration
 * @returns {boolean} - True if configuration is valid
 */
export function validateApiConfig() {
  if (!config.kalshi.apiKeyId) {
    logger.error('API Key ID not configured');
    return false;
  }

  try {
    loadPrivateKey();
    return true;
  } catch (error) {
    logger.error('Private key validation failed', { error: error.message });
    return false;
  }
}

export default {
  loadPrivateKey,
  signPssText,
  generateAuthHeaders,
  validateApiConfig
};
