import fetch from 'node-fetch';
import dotenv from 'dotenv';
dotenv.config();

async function checkAPIKey() {
  const apiKey = process.env.GEMINI_API_KEY;
  console.log('Checking API Key:', apiKey);
  
  // Try to list available models
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1/models?key=${apiKey}`);
    const data = await response.json();
    
    if (response.ok) {
      console.log('✅ API Key is valid!');
      console.log('Available models:');
      data.models.forEach(model => {
        console.log(`- ${model.name} (supports: ${model.supportedGenerationMethods})`);
      });
    } else {
      console.log('❌ API Key error:', data.error);
    }
  } catch (error) {
    console.log('❌ Network error:', error.message);
  }
}

checkAPIKey();