#!/usr/bin/env node

import KalshiApi from './src/api/kalshiApi.js';
import { config } from './src/config/config.js';
import logger from './src/utils/logger.js';

/**
 * Simple API test script to discover Kalshi data
 */
async function testApi() {
  console.log('🧪 Testing Kalshi API Connection...\n');
  
  try {
    const api = new KalshiApi();
    
    // Test 1: Get Exchange Status (public endpoint - should work)
    console.log('✅ Test 1: Exchange Status');
    try {
      const status = await api.getExchangeStatus();
      console.log('   Exchange Status:', status.status);
      console.log('   Message:', status.message || 'No message');
    } catch (error) {
      console.log('   ❌ Failed:', error.message);
    }
    console.log();

    // Test 2: Get Events (public endpoint)
    console.log('✅ Test 2: Get Events');
    try {
      const events = await api.getEvents(5);
      console.log(`   Found ${events.events?.length || 0} events`);
      if (events.events && events.events.length > 0) {
        events.events.slice(0, 3).forEach(event => {
          console.log(`   - ${event.title} (${event.id})`);
        });
      }
    } catch (error) {
      console.log('   ❌ Failed:', error.message);
    }
    console.log();

    // Test 3: Get Markets (public endpoint)
    console.log('✅ Test 3: Get Markets');
    try {
      const markets = await api.getMarkets(5);
      console.log(`   Found ${markets.markets?.length || 0} markets`);
      if (markets.markets && markets.markets.length > 0) {
        markets.markets.slice(0, 3).forEach(market => {
          console.log(`   - ${market.title} (${market.id})`);
          console.log(`     Status: ${market.status}, Type: ${market.type}`);
        });
      }
    } catch (error) {
      console.log('   ❌ Failed:', error.message);
    }
    console.log();

    // Test 4: Get Series (public endpoint)
    console.log('✅ Test 4: Get Series');
    try {
      const series = await api.getSeries(5);
      console.log(`   Found ${series.series?.length || 0} series`);
      if (series.series && series.series.length > 0) {
        series.series.slice(0, 3).forEach(s => {
          console.log(`   - ${s.title} (${s.id})`);
        });
      }
    } catch (error) {
      console.log('   ❌ Failed:', error.message);
    }
    console.log();

    // Test 5: Portfolio Balance (requires authentication)
    console.log('✅ Test 5: Portfolio Balance (Authenticated)');
    try {
      const balance = await api.getPortfolioBalance();
      console.log('   Balance:', balance.balance?.balance);
      console.log('   Currency:', balance.balance?.currency);
    } catch (error) {
      console.log('   ❌ Authentication failed:', error.message);
      console.log('   This means your API key needs to be configured properly');
    }
    console.log();

    console.log('🎉 API Test Complete!');
    console.log('\n📝 To discover more data:');
    console.log('   1. Fix your API key configuration');
    console.log('   2. Use the bot CLI commands');
    console.log('   3. Check the logs for detailed information');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

// Run the test
testApi().catch((error) => {
  console.error('❌ Test execution failed:', error.message);
  process.exit(1);
});
