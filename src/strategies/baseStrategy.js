import { config } from '../config/config.js';
import logger from '../utils/logger.js';

/**
 * Base Strategy Class
 * Provides common functionality for all trading strategies
 */
export class BaseStrategy {
  constructor(name, api, websocket) {
    this.name = name;
    this.api = api;
    this.websocket = websocket;
    this.isActive = false;
    this.positions = new Map();
    this.orders = new Map();
    this.pnl = 0;
    this.totalTrades = 0;
    this.winningTrades = 0;
    this.losingTrades = 0;
    
    // Risk management parameters
    this.maxPositionSize = config.trading.maxPositionSize;
    this.riskPercentage = config.trading.riskPercentage;
    this.stopLossPercentage = config.trading.stopLossPercentage;
    this.takeProfitPercentage = config.trading.takeProfitPercentage;
    
    // Strategy state
    this.lastUpdate = null;
    this.errors = [];
  }

  /**
   * Initializes the strategy
   */
  async initialize() {
    try {
      logger.info(`Initializing strategy: ${this.name}`);
      
      // Load current positions
      await this.loadPositions();
      
      // Load open orders
      await this.loadOrders();
      
      // Set up WebSocket handlers
      this.setupWebSocketHandlers();
      
      this.isActive = true;
      logger.info(`Strategy ${this.name} initialized successfully`);
    } catch (error) {
      logger.error(`Failed to initialize strategy ${this.name}`, { error: error.message });
      throw error;
    }
  }

  /**
   * Starts the strategy
   */
  async start() {
    if (!this.isActive) {
      await this.initialize();
    }
    
    logger.info(`Starting strategy: ${this.name}`);
    this.startTrading();
  }

  /**
   * Stops the strategy
   */
  async stop() {
    logger.info(`Stopping strategy: ${this.name}`);
    this.isActive = false;
    
    // Cancel all open orders
    await this.cancelAllOrders();
    
    // Close WebSocket connection
    if (this.websocket) {
      this.websocket.disconnect();
    }
  }

  /**
   * Loads current positions from the API
   */
  async loadPositions() {
    try {
      const response = await this.api.getPortfolioPositions();
      if (response.positions) {
        response.positions.forEach(position => {
          this.positions.set(position.market_id, {
            marketId: position.market_id,
            side: position.side,
            quantity: position.quantity,
            avgPrice: position.avg_price,
            pnl: position.pnl,
            lastUpdated: new Date()
          });
        });
      }
      logger.info(`Loaded ${this.positions.size} positions`);
    } catch (error) {
      logger.error('Failed to load positions', { error: error.message });
    }
  }

  /**
   * Loads open orders from the API
   */
  async loadOrders() {
    try {
      const response = await this.api.getOrders();
      if (response.orders) {
        response.orders.forEach(order => {
          this.orders.set(order.id, {
            id: order.id,
            marketId: order.market_id,
            side: order.side,
            type: order.type,
            quantity: order.quantity,
            price: order.price,
            status: order.status,
            createdAt: new Date(order.created_at)
          });
        });
      }
      logger.info(`Loaded ${this.orders.size} open orders`);
    } catch (error) {
      logger.error('Failed to load orders', { error: error.message });
    }
  }

  /**
   * Sets up WebSocket message handlers
   */
  setupWebSocketHandlers() {
    if (!this.websocket) return;

    // Handle order updates
    this.websocket.onMessage('order_update', (message) => {
      this.handleOrderUpdate(message);
    });

    // Handle fill updates
    this.websocket.onMessage('fill_update', (message) => {
      this.handleFillUpdate(message);
    });

    // Handle position updates
    this.websocket.onMessage('position_update', (message) => {
      this.handlePositionUpdate(message);
    });

    // Handle market data updates
    this.websocket.onMessage('market_update', (message) => {
      this.handleMarketUpdate(message);
    });
  }

  /**
   * Handles order updates from WebSocket
   */
  handleOrderUpdate(message) {
    const { order_id, status } = message;
    const order = this.orders.get(order_id);
    
    if (order) {
      order.status = status;
      order.lastUpdated = new Date();
      
      if (status === 'filled' || status === 'cancelled') {
        this.orders.delete(order_id);
      }
      
      logger.debug('Order status updated', { orderId: order_id, status });
    }
  }

  /**
   * Handles fill updates from WebSocket
   */
  handleFillUpdate(message) {
    const { order_id, market_id, side, quantity, price } = message;
    
    // Update position
    this.updatePosition(market_id, side, quantity, price);
    
    // Update trade statistics
    this.totalTrades++;
    this.lastUpdate = new Date();
    
    logger.info('Fill received', { orderId: order_id, marketId: market_id, side, quantity, price });
  }

  /**
   * Handles position updates from WebSocket
   */
  handlePositionUpdate(message) {
    const { market_id, side, quantity, avg_price, pnl } = message;
    this.updatePosition(market_id, side, quantity, avg_price, pnl);
  }

  /**
   * Handles market data updates from WebSocket
   */
  handleMarketUpdate(message) {
    // Override in derived classes for specific market data handling
    this.onMarketUpdate(message);
  }

  /**
   * Updates position information
   */
  updatePosition(marketId, side, quantity, price, pnl = null) {
    const existingPosition = this.positions.get(marketId);
    
    if (existingPosition) {
      if (quantity === 0) {
        // Position closed
        this.positions.delete(marketId);
        logger.info('Position closed', { marketId, side, pnl });
      } else {
        // Position updated
        existingPosition.quantity = quantity;
        existingPosition.avgPrice = price;
        existingPosition.pnl = pnl;
        existingPosition.lastUpdated = new Date();
      }
    } else if (quantity > 0) {
      // New position
      this.positions.set(marketId, {
        marketId,
        side,
        quantity,
        avgPrice: price,
        pnl: pnl || 0,
        lastUpdated: new Date()
      });
      logger.info('New position opened', { marketId, side, quantity, price });
    }
  }

  /**
   * Places a buy order
   */
  async buy(marketId, quantity, price = null, orderType = 'limit') {
    return this.placeOrder(marketId, 'buy', orderType, quantity, price);
  }

  /**
   * Places a sell order
   */
  async sell(marketId, quantity, price = null, orderType = 'limit') {
    return this.placeOrder(marketId, 'sell', orderType, quantity, price);
  }

  /**
   * Places an order with risk management
   */
  async placeOrder(marketId, side, type, quantity, price = null) {
    try {
      // Risk management checks
      if (!this.checkRiskLimits(marketId, side, quantity, price)) {
        throw new Error('Risk limits exceeded');
      }

      const order = await this.api.createOrder(marketId, side, type, quantity, price);
      
      if (order.order) {
        this.orders.set(order.order.id, {
          id: order.order.id,
          marketId,
          side,
          type,
          quantity,
          price,
          status: order.order.status,
          createdAt: new Date()
        });
        
        logger.info('Order placed successfully', {
          orderId: order.order.id,
          marketId,
          side,
          type,
          quantity,
          price
        });
        
        return order.order;
      }
    } catch (error) {
      logger.error('Failed to place order', {
        marketId,
        side,
        type,
        quantity,
        price,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Checks risk management limits
   */
  checkRiskLimits(marketId, side, quantity, price) {
    // Check position size limits
    if (quantity > this.maxPositionSize) {
      logger.warn('Position size exceeds limit', { quantity, maxSize: this.maxPositionSize });
      return false;
    }

    // Check portfolio risk
    const currentPosition = this.positions.get(marketId);
    if (currentPosition) {
      const totalExposure = (currentPosition.quantity + quantity) * (price || currentPosition.avgPrice);
      // Add more sophisticated risk checks here
    }

    return true;
  }

  /**
   * Cancels an order
   */
  async cancelOrder(orderId) {
    try {
      await this.api.cancelOrder(orderId);
      this.orders.delete(orderId);
      logger.info('Order cancelled', { orderId });
    } catch (error) {
      logger.error('Failed to cancel order', { orderId, error: error.message });
      throw error;
    }
  }

  /**
   * Cancels all orders for a market
   */
  async cancelAllOrders(marketId = null) {
    try {
      await this.api.cancelAllOrders(marketId);
      
      if (marketId) {
        // Remove orders for specific market
        for (const [orderId, order] of this.orders) {
          if (order.marketId === marketId) {
            this.orders.delete(orderId);
          }
        }
      } else {
        // Remove all orders
        this.orders.clear();
      }
      
      logger.info('Orders cancelled', { marketId: marketId || 'all' });
    } catch (error) {
      logger.error('Failed to cancel orders', { marketId, error: error.message });
      throw error;
    }
  }

  /**
   * Gets strategy performance metrics
   */
  getPerformanceMetrics() {
    const winRate = this.totalTrades > 0 ? (this.winningTrades / this.totalTrades) * 100 : 0;
    
    return {
      name: this.name,
      isActive: this.isActive,
      totalTrades: this.totalTrades,
      winningTrades: this.winningTrades,
      losingTrades: this.losingTrades,
      winRate: winRate.toFixed(2) + '%',
      pnl: this.pnl,
      positions: this.positions.size,
      openOrders: this.orders.size,
      lastUpdate: this.lastUpdate
    };
  }

  /**
   * Abstract method for market data handling - override in derived classes
   */
  onMarketUpdate(message) {
    // Override in derived classes
  }

  /**
   * Abstract method for starting trading - override in derived classes
   */
  startTrading() {
    // Override in derived classes
    logger.info(`Strategy ${this.name} trading started`);
  }

  /**
   * Abstract method for strategy logic - override in derived classes
   */
  async executeStrategy() {
    // Override in derived classes
    throw new Error('executeStrategy method must be implemented in derived class');
  }
}
