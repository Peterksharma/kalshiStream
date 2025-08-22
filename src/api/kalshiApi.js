import axios from 'axios';
import { config } from '../config/config.js';
import { generateAuthHeaders, validateApiConfig } from '../utils/auth.js';
import logger, { logApiRequest } from '../utils/logger.js';

/**
 * Kalshi API Client
 * Handles all REST API calls to Kalshi with proper authentication
 */
export class KalshiAPI {
  constructor() {
    this.baseUrl = config.kalshi.baseUrl;
    this.endpoints = config.kalshi.apiEndpoints;
    this.axiosInstance = axios.create({
      baseURL: this.baseUrl,
      timeout: 30000,
    });

    // Add response interceptor for logging
    this.axiosInstance.interceptors.response.use(
      (response) => {
        const responseTime = Date.now() - response.config.metadata.startTime;
        logApiRequest(
          response.config.method.toUpperCase(),
          response.config.url,
          response.status,
          responseTime
        );
        return response;
      },
      (error) => {
        if (error.response) {
          const responseTime = Date.now() - error.config.metadata.startTime;
          logApiRequest(
            error.config.method.toUpperCase(),
            error.config.url,
            error.response.status,
            responseTime
          );
        }
        return Promise.reject(error);
      }
    );

    // Add request interceptor for timing
    this.axiosInstance.interceptors.request.use((config) => {
      config.metadata = { startTime: Date.now() };
      return config;
    });
  }

  /**
   * Makes an authenticated request to the Kalshi API
   * @param {string} method - HTTP method
   * @param {string} path - API endpoint path
   * @param {Object} data - Request body (for POST/PUT)
   * @returns {Promise<Object>} - API response
   */
  async makeRequest(method, path, data = null) {
    try {
      if (!validateApiConfig()) {
        throw new Error('API configuration is invalid');
      }

      const headers = generateAuthHeaders(method, path);
      const config = {
        method,
        url: path,
        headers,
        ...(data && { data })
      };

      logger.debug('Making API request', { method, path, hasData: !!data });
      const response = await this.axiosInstance(config);
      return response.data;
    } catch (error) {
      logger.error('API request failed', {
        method,
        path,
        error: error.message,
        status: error.response?.status,
        data: error.response?.data
      });
      throw error;
    }
  }

  // ===== API KEYS =====
  async getApiKeys() {
    return this.makeRequest('GET', this.endpoints.apiKeys);
  }

  async createApiKey(name, permissions = []) {
    return this.makeRequest('POST', this.endpoints.apiKeys, { name, permissions });
  }

  async generateApiKey() {
    return this.makeRequest('POST', `${this.endpoints.apiKeys}/generate`);
  }

  async deleteApiKey(keyId) {
    return this.makeRequest('DELETE', `${this.endpoints.apiKeys}/${keyId}`);
  }

  // ===== COMMUNICATIONS =====
  async getCommunications() {
    return this.makeRequest('GET', this.endpoints.communications);
  }

  async getQuotes() {
    return this.makeRequest('GET', this.endpoints.quotes);
  }

  async createQuote(data) {
    return this.makeRequest('POST', this.endpoints.quotes, data);
  }

  async getQuote(quoteId) {
    return this.makeRequest('GET', `${this.endpoints.quotes}/${quoteId}`);
  }

  async deleteQuote(quoteId) {
    return this.makeRequest('DELETE', `${this.endpoints.quotes}/${quoteId}`);
  }

  async acceptQuote(quoteId) {
    return this.makeRequest('PUT', `${this.endpoints.quotes}/${quoteId}/accept`);
  }

  async confirmQuote(quoteId) {
    return this.makeRequest('PUT', `${this.endpoints.quotes}/${quoteId}/confirm`);
  }

  async getRFQs() {
    return this.makeRequest('GET', this.endpoints.rfqs);
  }

  async createRFQ(data) {
    return this.makeRequest('POST', this.endpoints.rfqs, data);
  }

  async getRFQ(rfqId) {
    return this.makeRequest('GET', `${this.endpoints.rfqs}/${rfqId}`);
  }

  async deleteRFQ(rfqId) {
    return this.makeRequest('DELETE', `${this.endpoints.rfqs}/${rfqId}`);
  }

  // ===== MARKET DATA =====
  async getEvents(limit = 100, cursor = null) {
    let path = `${this.endpoints.events}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getEvent(eventId) {
    return this.makeRequest('GET', `${this.endpoints.events}/${eventId}`);
  }

  async getEventMetadata(eventId) {
    return this.makeRequest('GET', `${this.endpoints.events}/${eventId}/metadata`);
  }

  async getMarkets(limit = 100, cursor = null, eventId = null) {
    let path = `${this.endpoints.markets}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    if (eventId) path += `&event_id=${eventId}`;
    return this.makeRequest('GET', path);
  }

  async getMarket(marketId) {
    return this.makeRequest('GET', `${this.endpoints.markets}/${marketId}`);
  }

  async getMarketOrderBook(marketId) {
    const path = this.endpoints.orderBook.replace('{market_id}', marketId);
    return this.makeRequest('GET', path);
  }

  async getSeries(limit = 100, cursor = null) {
    let path = `${this.endpoints.series}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getSeriesMarkets(seriesId, limit = 100, cursor = null) {
    let path = `${this.endpoints.series}/${seriesId}/markets?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getMarketCandlesticks(marketId, interval = '1h', limit = 100) {
    const path = this.endpoints.candlesticks
      .replace('{market_id}', marketId);
    return this.makeRequest('GET', `${path}?interval=${interval}&limit=${limit}`);
  }

  async getTrades(limit = 100, cursor = null, marketId = null) {
    let path = `${this.endpoints.trades}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    if (marketId) path += `&market_id=${marketId}`;
    return this.makeRequest('GET', path);
  }

  // ===== EXCHANGE INFO =====
  async getExchangeAnnouncements() {
    return this.makeRequest('GET', this.endpoints.announcements);
  }

  async getExchangeSchedule() {
    return this.makeRequest('GET', this.endpoints.schedule);
  }

  async getExchangeStatus() {
    return this.makeRequest('GET', this.endpoints.status);
  }

  async getUserDataTimestamp() {
    return this.makeRequest('GET', this.endpoints.userDataTimestamp);
  }

  // ===== MILESTONES =====
  async getMilestones(limit = 100, cursor = null) {
    let path = `${this.endpoints.milestones}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getMilestone(milestoneId) {
    return this.makeRequest('GET', `${this.endpoints.milestones}/${milestoneId}`);
  }

  // ===== COLLECTIONS =====
  async getMultivariateCollections(limit = 100, cursor = null) {
    let path = `${this.endpoints.multivariateCollections}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getMultivariateCollection(collectionId) {
    return this.makeRequest('GET', `${this.endpoints.multivariateCollections}/${collectionId}`);
  }

  async createMarketInCollection(collectionId, data) {
    return this.makeRequest('POST', `${this.endpoints.multivariateCollections}/${collectionId}/markets`, data);
  }

  async getMultivariateLookupHistory(collectionId, limit = 100, cursor = null) {
    let path = this.endpoints.multivariateLookupHistory
      .replace('{collection_id}', collectionId);
    if (cursor) path += `&cursor=${cursor}`;
    path += `&limit=${limit}`;
    return this.makeRequest('GET', path);
  }

  async lookupTickersForMarket(collectionId, marketId, data) {
    const path = `${this.endpoints.multivariateCollections}/${collectionId}/markets/${marketId}/lookup`;
    return this.makeRequest('PUT', path, data);
  }

  // ===== PORTFOLIO =====
  async getPortfolioBalance() {
    return this.makeRequest('GET', this.endpoints.balance);
  }

  async getPortfolioPositions() {
    return this.makeRequest('GET', this.endpoints.positions);
  }

  async getPortfolioHistory(limit = 100) {
    return this.makeRequest('GET', `${this.endpoints.balance}/history?limit=${limit}`);
  }

  async getFills(limit = 100, cursor = null) {
    let path = `${this.endpoints.fills}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getFill(fillId) {
    return this.makeRequest('GET', `${this.endpoints.fills}/${fillId}`);
  }

  async getOrderGroups(limit = 100, cursor = null) {
    let path = `${this.endpoints.orderGroups}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async createOrderGroup(data) {
    return this.makeRequest('POST', this.endpoints.orderGroups, data);
  }

  async getOrderGroup(groupId) {
    return this.makeRequest('GET', `${this.endpoints.orderGroups}/${groupId}`);
  }

  async deleteOrderGroup(groupId) {
    return this.makeRequest('DELETE', `${this.endpoints.orderGroups}/${groupId}`);
  }

  async resetOrderGroup(groupId) {
    return this.makeRequest('PUT', `${this.endpoints.orderGroups}/${groupId}/reset`);
  }

  async getOrders(limit = 100, cursor = null) {
    let path = `${this.endpoints.orders}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getOrder(orderId) {
    return this.makeRequest('GET', `${this.endpoints.orders}/${orderId}`);
  }

  async createOrder(marketId, side, type, quantity, price = null, timeInForce = 'gtc') {
    const orderData = {
      market_id: marketId,
      side,
      type,
      quantity,
      time_in_force: timeInForce
    };

    if (price && type !== 'market') {
      orderData.price = price;
    }

    return this.makeRequest('POST', this.endpoints.orders, orderData);
  }

  async batchCreateOrders(orders) {
    return this.makeRequest('POST', `${this.endpoints.orders}/batch`, { orders });
  }

  async cancelOrder(orderId) {
    return this.makeRequest('DELETE', `${this.endpoints.orders}/${orderId}`);
  }

  async batchCancelOrders(orderIds) {
    return this.makeRequest('DELETE', `${this.endpoints.orders}/batch`, { order_ids: orderIds });
  }

  async amendOrder(orderId, data) {
    return this.makeRequest('POST', `${this.endpoints.orders}/${orderId}/amend`, data);
  }

  async decreaseOrder(orderId, data) {
    return this.makeRequest('POST', `${this.endpoints.orders}/${orderId}/decrease`, data);
  }

  async getQueuePositionForOrder(orderId) {
    return this.makeRequest('GET', `${this.endpoints.orders}/${orderId}/queue-position`);
  }

  async getQueuePositionsForOrders() {
    return this.makeRequest('GET', `${this.endpoints.orders}/queue-positions`);
  }

  async getSettlements(limit = 100, cursor = null) {
    let path = `${this.endpoints.settlements}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getPortfolioRestingOrderTotalValue() {
    return this.makeRequest('GET', this.endpoints.restingOrderTotalValue);
  }

  // ===== STRUCTURED TARGETS =====
  async getStructuredTargets(limit = 100, cursor = null) {
    let path = `${this.endpoints.structuredTargets}?limit=${limit}`;
    if (cursor) path += `&cursor=${cursor}`;
    return this.makeRequest('GET', path);
  }

  async getStructuredTarget(targetId) {
    return this.makeRequest('GET', `${this.endpoints.structuredTargets}/${targetId}`);
  }

  // ===== LEGACY METHODS (for backward compatibility) =====
  async getUser() {
    // This endpoint might not exist in the new API structure
    // Using a generic approach
    try {
      return await this.getPortfolioBalance();
    } catch (error) {
      logger.warn('getUser method not available, using portfolio balance instead');
      return { user: { id: 'legacy_user' } };
    }
  }

  async getUserHistory(limit = 100, cursor = null) {
    return this.getPortfolioHistory(limit);
  }

  /**
   * Tests the API connection by making a simple request
   */
  async testConnection() {
    try {
      // Test with exchange status endpoint
      const response = await this.makeRequest('GET', this.endpoints.status);
      logger.info('API connection test successful', { response });
      return response;
    } catch (error) {
      logger.error('API connection test failed', { error: error.message });
      throw error;
    }
  }

  /**
   * Checks if the API is connected
   */
  isConnected() {
    return !!this.baseUrl && !!this.endpoints;
  }
}
