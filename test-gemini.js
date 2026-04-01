import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';
dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function testGemini() {
  try {
    console.log('Testing Gemini API...');
    console.log('API Key:', process.env.GEMINI_API_KEY);
    
    // Try different model names
    const modelNames = [
      "gemini-1.5-pro",
      "gemini-1.0-pro",
      "gemini-pro-vision",
      "gemini-pro"
    ];
    
    for (const modelName of modelNames) {
      try {
        console.log(`\nTrying model: ${modelName}`);
        const model = genAI.getGenerativeModel({ model: modelName });
        
        const prompt = "Say 'Hello, Gemini is working!' in JSON format like this: {\"message\": \"your response\"}";
        
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        
        console.log(`✅ Success with ${modelName}:`, text);
        return true;
      } catch (modelError) {
        console.log(`❌ ${modelName} failed:`, modelError.message);
      }
    }
    
    console.log('\n❌ All model attempts failed');
    return false;
    
  } catch (error) {
    console.error('❌ Gemini Error:', error.message);
    return false;
  }
}

testGemini();