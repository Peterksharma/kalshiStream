import WebSocket from 'ws';
import { EventEmitter } from 'events';
import { config } from '../config/config.js';
import { loadPrivateKey, signPssText } from '../utils/auth.js';
import logger from '../utils/logger.js';

/**
 * Kalshi WebSocket Client
 * Handles real-time data streams from Kalshi using the official WebSocket API
 */
export class KalshiWebSocket extends EventEmitter {
  constructor() {
    super(); // Call the parent constructor
    this.wsUrl = config.kalshi.wsUrl;
    this.wsConfig = config.websocket;
    
    this.ws = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = this.wsConfig.reconnectAttempts;
    this.reconnectDelay = this.wsConfig.reconnectDelay;
    this.heartbeatInterval = null;
    this.heartbeatIntervalMs = this.wsConfig.heartbeatInterval;
    this.connectionTimeout = this.wsConfig.connectionTimeout;
    
    this.subscriptions = new Map(); // channel -> subscription details
    this.messageHandlers = new Map(); // message_type -> handler function
    this.channelHandlers = new Map(); // channel -> handler function
    this.connectionPromise = null;
    this.messageId = 1;
    
    // Kalshi WebSocket message types
    this.messageTypes = {
      // Connection
      subscribed: 'subscribed',
      error: 'error',
      
      // Market Data
      ticker: 'ticker',
      orderbook_snapshot: 'orderbook_snapshot',
      orderbook_delta: 'orderbook_delta',
      trades: 'trades',
      
      // User Data (authenticated)
      fill: 'fill',
      order_update: 'order_update',
      position_update: 'position_update'
    };
    
    // Available channels
    this.availableChannels = {
      ticker: 'ticker',
      orderbook: 'orderbook',
      orderbook_delta: 'orderbook_delta',
      trades: 'trades',
      fill: 'fill',
      order_update: 'order_update',
      position_update: 'position_update'
    };
  }

  /**
   * Connects to the Kalshi WebSocket API
   * @returns {Promise<void>}
   */
  async connect() {
    if (this.connectionPromise) {
      return this.connectionPromise;
    }

    this.connectionPromise = new Promise((resolve, reject) => {
      try {
        logger.info('Connecting to Kalshi WebSocket', { url: this.wsUrl });
        
        // Generate authentication headers for WebSocket connection
        const headers = this.generateWebSocketHeaders();
        
        // Create WebSocket connection with authentication headers
        this.ws = new WebSocket(this.wsUrl, {
          headers: headers
        });
        
        this.ws.on('open', () => {
          logger.info('WebSocket connected successfully');
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.startHeartbeat();
          this.resubscribe();
          
          // Auto-subscribe to default channels if enabled
          if (this.wsConfig.autoSubscribe) {
            this.subscribeToDefaultChannels();
          }
          
          resolve();
        });

        this.ws.on('message', (data) => {
          this.handleMessage(data);
        });

        this.ws.on('close', (code, reason) => {
          logger.warn('WebSocket connection closed', { code, reason: reason.toString() });
          this.isConnected = false;
          this.stopHeartbeat();
          this.handleReconnection();
        });

        this.ws.on('error', (error) => {
          logger.error('WebSocket error', { error: error.message });
          reject(error);
        });

        // Set connection timeout
        setTimeout(() => {
          if (!this.isConnected) {
            this.ws.terminate();
            reject(new Error('WebSocket connection timeout'));
          }
        }, this.connectionTimeout);

      } catch (error) {
        logger.error('Failed to create WebSocket connection', { error: error.message });
        reject(error);
      }
    });

    return this.connectionPromise;
  }

  /**
   * Generates authentication headers for WebSocket connection
   * @returns {Object} - Headers object
   */
  generateWebSocketHeaders() {
    try {
      // For WebSocket, we need to sign: timestamp + "GET" + "/trade-api/ws/v2"
      const timestamp = Date.now().toString();
      const path = "/trade-api/ws/v2";
      const msgString = timestamp + "GET" + path;
      
      const privateKey = loadPrivateKey();
      const signature = signPssText(privateKey, msgString);
      
      return {
        'KALSHI-ACCESS-KEY': config.kalshi.apiKeyId,
        'KALSHI-ACCESS-SIGNATURE': signature,
        'KALSHI-ACCESS-TIMESTAMP': timestamp,
        'Content-Type': 'application/json'
      };
    } catch (error) {
      logger.error('Failed to generate WebSocket headers', { error: error.message });
      // Return empty headers if auth fails - connection will fail but won't crash
      return {};
    }
  }

  /**
   * Disconnects from the WebSocket
   */
  disconnect() {
    if (this.ws) {
      logger.info('Disconnecting from WebSocket');
      this.stopHeartbeat();
      this.ws.close();
      this.ws = null;
      this.isConnected = false;
      this.connectionPromise = null;
    }
  }

  /**
   * Handles reconnection logic
   */
  handleReconnection() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error('Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    
    logger.info(`Attempting to reconnect in ${delay}ms (attempt ${this.reconnectAttempts})`);
    
    setTimeout(() => {
      this.connect().catch((error) => {
        logger.error('Reconnection failed', { error: error.message });
      });
    }, delay);
  }

  /**
   * Starts heartbeat to keep connection alive
   */
  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      if (this.isConnected && this.ws.readyState === WebSocket.OPEN) {
        this.ws.ping();
      }
    }, this.heartbeatIntervalMs);
  }

  /**
   * Stops heartbeat
   */
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /**
   * Handles incoming WebSocket messages
   * @param {Buffer|string} data - Raw message data
   */
  handleMessage(data) {
    try {
      const message = JSON.parse(data.toString());
      logger.debug('Received WebSocket message', { 
        type: message.type, 
        id: message.id,
        timestamp: new Date().toISOString()
      });
      
      // Route message to appropriate handler based on type
      const handler = this.messageHandlers.get(message.type);
      if (handler) {
        handler(message);
      }
      
      // Handle specific message types
      this.handleSpecificMessageTypes(message);
      
    } catch (error) {
      logger.error('Failed to parse WebSocket message', { error: error.message, data: data.toString() });
    }
  }

  /**
   * Handles specific message types with built-in logic
   * @param {Object} message - Parsed message object
   */
  handleSpecificMessageTypes(message) {
    switch (message.type) {
      case this.messageTypes.subscribed:
        this.handleSubscribed(message);
        break;
      case this.messageTypes.ticker:
        this.handleTicker(message);
        break;
      case this.messageTypes.orderbook_snapshot:
        this.handleOrderbookSnapshot(message);
        break;
      case this.messageTypes.orderbook_delta:
        this.handleOrderbookDelta(message);
        break;
      case this.messageTypes.trades:
        this.handleTrades(message);
        break;
      case this.messageTypes.fill:
        this.handleFill(message);
        break;
      case this.messageTypes.order_update:
        this.handleOrderUpdate(message);
        break;
      case this.messageTypes.error:
        this.handleErrorMessage(message);
        break;
      default:
        logger.debug('No specific handler for message type', { type: message.type });
    }
  }

  /**
   * Handles subscription confirmation
   */
  handleSubscribed(message) {
    logger.info('Successfully subscribed to channel', { 
      id: message.id,
      data: message.data 
    });
  }

  /**
   * Handles ticker updates
   */
  handleTicker(message) {
    try {
      const data = message.msg || message.data; // Handle both message formats
      
      if (!data) {
        logger.warn('Ticker message missing data', { message });
        return;
      }

      // Extract ticker data with proper field names
      const tickerData = {
        marketId: data.market_id,
        marketTicker: data.market_ticker,
        price: data.price,
        yesBid: data.yes_bid,
        yesAsk: data.yes_ask,
        volume: data.volume,
        openInterest: data.open_interest,
        dollarVolume: data.dollar_volume,
        dollarOpenInterest: data.dollar_open_interest,
        timestamp: data.ts || data.timestamp
      };

      logger.debug('Ticker update received', tickerData);
      
      // Emit ticker event for strategy consumption
      this.emit('ticker', tickerData);
      
      // Log when ticker events are emitted
      logger.info('Ticker event emitted', { 
        marketId: tickerData.marketId,
        marketTicker: tickerData.marketTicker,
        price: tickerData.price
      });
      
    } catch (error) {
      logger.error('Failed to parse ticker message', { 
        error: error.message, 
        message: message 
      });
    }
  }

  /**
   * Handles orderbook snapshots
   */
  handleOrderbookSnapshot(message) {
    const data = message.data;
    logger.debug('Orderbook snapshot received', { 
      marketTicker: data.market_ticker,
      bids: data.bids?.length || 0,
      asks: data.asks?.length || 0
    });
  }

  /**
   * Handles orderbook delta updates
   */
  handleOrderbookDelta(message) {
    const data = message.data;
    const isOwnOrder = 'client_order_id' in data;
    
    logger.debug('Orderbook delta received', { 
      marketTicker: data.market_ticker,
      isOwnOrder,
      clientOrderId: data.client_order_id,
      changes: data.changes
    });
    
    if (isOwnOrder) {
      logger.info('Orderbook update caused by your order', { 
        clientOrderId: data.client_order_id 
      });
    }
  }

  /**
   * Handles trade updates
   */
  handleTrades(message) {
    const data = message.data;
    logger.debug('Trade received', { 
      marketTicker: data.market_ticker,
      price: data.price,
      quantity: data.quantity,
      side: data.side,
      timestamp: data.timestamp
    });
  }

  /**
   * Handles fill updates
   */
  handleFill(message) {
    const data = message.data;
    logger.info('Fill received', { 
      marketTicker: data.market_ticker,
      price: data.price,
      quantity: data.quantity,
      side: data.side,
      orderId: data.order_id
    });
  }

  /**
   * Handles order updates
   */
  handleOrderUpdate(message) {
    const data = message.data;
    logger.debug('Order update received', { 
      orderId: data.order_id,
      status: data.status,
      marketTicker: data.market_ticker
    });
  }

  /**
   * Handles error messages
   */
  handleErrorMessage(message) {
    const data = message.msg || message.data; // Handle both message formats
    if (data) {
      logger.error('WebSocket error message', { 
        code: data.code,
        message: data.msg || data.message
      });
    } else {
      logger.error('WebSocket error message (unknown format)', { message });
    }
  }

  /**
   * Subscribes to a channel
   * @param {string} channel - Channel name
   * @param {Object} params - Subscription parameters
   */
  subscribe(channel, params = {}) {
    if (!this.isConnected) {
      logger.warn('Cannot subscribe: WebSocket not connected');
      return;
    }

    const subscription = {
      id: this.messageId++,
      cmd: 'subscribe',
      params: {
        channels: [channel],
        ...params
      }
    };

    this.ws.send(JSON.stringify(subscription));
    this.subscriptions.set(channel, { params, timestamp: new Date() });
    logger.info('Subscribed to channel', { channel, params });
  }

  /**
   * Unsubscribes from a channel
   * @param {string} channel - Channel name
   */
  unsubscribe(channel) {
    if (!this.isConnected) {
      return;
    }

    const unsubscription = {
      id: this.messageId++,
      cmd: 'unsubscribe',
      params: {
        channels: [channel]
      }
    };

    this.ws.send(JSON.stringify(unsubscription));
    this.subscriptions.delete(channel);
    logger.info('Unsubscribed from channel', { channel });
  }

  /**
   * Subscribes to default channels
   */
  subscribeToDefaultChannels() {
    this.wsConfig.defaultChannels.forEach(channel => {
      this.subscribe(channel);
    });
  }

  /**
   * Resubscribes to all channels after reconnection
   */
  resubscribe() {
    if (this.subscriptions.size > 0) {
      logger.info('Resubscribing to channels', { 
        channels: Array.from(this.subscriptions.keys()) 
      });
      
      for (const [channel, details] of this.subscriptions) {
        this.subscribe(channel, details.params);
      }
    }
  }

  /**
   * Registers a message handler for a specific message type
   * @param {string} type - Message type
   * @param {Function} handler - Handler function
   */
  onMessage(type, handler) {
    this.messageHandlers.set(type, handler);
  }

  /**
   * Registers a channel-specific handler
   * @param {string} channel - Channel name
   * @param {Function} handler - Handler function
   */
  onChannel(channel, handler) {
    this.channelHandlers.set(channel, handler);
  }

  /**
   * Sends a message to the WebSocket
   * @param {Object} message - Message to send
   */
  send(message) {
    if (this.isConnected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      logger.warn('Cannot send message: WebSocket not connected');
    }
  }

  /**
   * Gets connection status
   * @returns {boolean} - True if connected
   */
  getConnectionStatus() {
    return this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  /**
   * Gets subscription information
   * @returns {Object} - Subscription details
   */
  getSubscriptions() {
    const subscriptions = {};
    for (const [channel, details] of this.subscriptions) {
      subscriptions[channel] = {
        params: details.params,
        timestamp: details.timestamp,
        active: this.isConnected
      };
    }
    return subscriptions;
  }

  /**
   * Gets available channels
   * @returns {Object} - Available WebSocket channels
   */
  getAvailableChannels() {
    return this.availableChannels;
  }

  /**
   * Gets message types
   * @returns {Object} - Available message types
   */
  getMessageTypes() {
    return this.messageTypes;
  }
}
