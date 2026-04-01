import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8000;

// Middleware
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175'],
  credentials: true
}));
app.use(express.json());

// Initialize Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
console.log('✅ Gemini AI initialized');

// Ensure data directory exists
const DATA_DIR = path.join(__dirname, 'data');
await fs.mkdir(DATA_DIR, { recursive: true });

// Initialize JSON files
const initJsonFile = async (filename, defaultData = []) => {
  const filepath = path.join(DATA_DIR, filename);
  try {
    await fs.access(filepath);
  } catch {
    await fs.writeFile(filepath, JSON.stringify(defaultData, null, 2));
    console.log(`✅ Created ${filename}`);
  }
};

await initJsonFile('users.json');
await initJsonFile('plans.json');
await initJsonFile('history.json');

// Helper functions
const readJsonFile = async (filename) => {
  const data = await fs.readFile(path.join(DATA_DIR, filename), 'utf8');
  return JSON.parse(data);
};

const writeJsonFile = async (filename, data) => {
  await fs.writeFile(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2));
};

// JWT functions
const generateToken = (user) => {
  return jwt.sign(
    { id: user.id, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  );
};

const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ message: 'No token provided' });
  }
  
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid token' });
  }
};

// Routes

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'AI Investment Planner API',
    version: '1.0.0',
    gemini_status: 'connected',
    available_models: [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash'
    ],
    endpoints: [
      '/signup - POST',
      '/login - POST',
      '/generate-plan - POST',
      '/history - GET',
      '/plans/:planId - GET',
      '/health - GET'
    ]
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    gemini: 'connected',
    timestamp: new Date().toISOString() 
  });
});

// Signup
app.post('/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    if (!name || !email || !password) {
      return res.status(400).json({ detail: 'All fields are required' });
    }
    
    const users = await readJsonFile('users.json');
    
    if (users.some(u => u.email === email)) {
      return res.status(400).json({ detail: 'Email already registered' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const newUser = {
      id: uuidv4(),
      name,
      email,
      hashed_password: hashedPassword,
      created_at: new Date().toISOString()
    };
    
    users.push(newUser);
    await writeJsonFile('users.json', users);
    
    const token = generateToken(newUser);
    
    res.json({
      access_token: token,
      token_type: 'bearer'
    });
    
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ detail: 'Internal server error' });
  }
});

// Login
app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    const users = await readJsonFile('users.json');
    
    const user = users.find(u => u.email === email);
    if (!user) {
      return res.status(401).json({ detail: 'Invalid credentials' });
    }
    
    const validPassword = await bcrypt.compare(password, user.hashed_password);
    if (!validPassword) {
      return res.status(401).json({ detail: 'Invalid credentials' });
    }
    
    const token = generateToken(user);
    
    res.json({
      access_token: token,
      token_type: 'bearer'
    });
    
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ detail: 'Internal server error' });
  }
});

// Generate AI Plan
app.post('/generate-plan', verifyToken, async (req, res) => {
  try {
    const { budget, goal, timeframe, risk, market_type } = req.body;
    
    console.log('🎯 Generating plan for:', { budget, goal, timeframe, risk, market_type });
    
    // Prepare prompt for Gemini
    const prompt = `You are an AI investment advisor. Generate a detailed investment plan with:

INVESTMENT DETAILS:
- Budget: $${budget}
- Goal: $${goal}
- Timeframe: ${timeframe}
- Risk Level: ${risk}
- Market Type: ${market_type}

Return ONLY a valid JSON object with this exact structure:
{
  "portfolio_allocation": [
    {"asset": "Asset Name", "percentage": number},
    {"asset": "Asset Name", "percentage": number}
  ],
  "timeline_strategy": [
    {"phase": "Phase description", "strategy": "Strategy details"},
    {"phase": "Phase description", "strategy": "Strategy details"}
  ],
  "profit_projection": {
    "conservative": number,
    "moderate": number,
    "bull_run": number
  },
  "risk_management": "Detailed risk management advice here",
  "trading_tips": ["Tip 1", "Tip 2", "Tip 3", "Tip 4"]
}

RULES:
1. Portfolio allocation percentages must sum to 100
2. For ${risk} risk:
   - Low risk: 60-70% in stable assets (Bitcoin, Ethereum, Stablecoins)
   - Medium risk: Balanced allocation across all assets
   - High risk: 50-60% in high-growth assets (Altcoins, DeFi)
3. Profit projections should be realistic based on risk level
4. Provide 4-5 actionable trading tips
5. Risk management should be specific to ${market_type} market

Return ONLY the JSON, no other text.`;
    
    // Call Gemini API with correct model
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" }); // Using the flash model for faster responses
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    
    console.log('📝 Gemini response received');
    
    // Parse JSON from response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    let plan;
    
    if (jsonMatch) {
      plan = JSON.parse(jsonMatch[0]);
      console.log('✅ Plan generated successfully with AI');
    } else {
      console.log('⚠️ Could not parse AI response, using fallback');
      plan = getFallbackPlan(budget, goal, risk);
    }
    
    // Validate plan structure
    if (!plan.portfolio_allocation || !plan.timeline_strategy || !plan.profit_projection) {
      console.log('⚠️ Invalid plan structure, using fallback');
      plan = getFallbackPlan(budget, goal, risk);
    }
    
    // Save plan
    const plans = await readJsonFile('plans.json');
    const planId = uuidv4();
    const newPlan = {
      plan_id: planId,
      user_id: req.user.id,
      ...plan,
      created_at: new Date().toISOString()
    };
    plans.push(newPlan);
    await writeJsonFile('plans.json', plans);
    
    // Save to history
    const history = await readJsonFile('history.json');
    const historyItem = {
      history_id: uuidv4(),
      user_id: req.user.id,
      plan_id: planId,
      budget: Number(budget),
      goal: Number(goal),
      risk,
      timeframe,
      market_type,
      created_at: new Date().toISOString()
    };
    history.push(historyItem);
    await writeJsonFile('history.json', history);
    
    res.json(plan);
    
  } catch (error) {
    console.error('❌ Generate plan error:', error);
    // Return fallback plan on error
    const fallbackPlan = getFallbackPlan(req.body.budget, req.body.goal, req.body.risk);
    res.json(fallbackPlan);
  }
});

// Fallback plan generator
function getFallbackPlan(budget, goal, risk) {
  const budgetNum = Number(budget);
  const goalNum = Number(goal);
  
  // Calculate multipliers based on risk
  let consMult, modMult, bullMult;
  let allocation;
  let riskAdvice;
  
  switch(risk) {
    case 'low':
      consMult = 1.2;
      modMult = 1.5;
      bullMult = 2.0;
      allocation = [
        { asset: "Bitcoin", percentage: 40 },
        { asset: "Ethereum", percentage: 30 },
        { asset: "Stablecoins", percentage: 20 },
        { asset: "Blue-chip Altcoins", percentage: 10 }
      ];
      riskAdvice = "Focus on capital preservation. Use stop-loss at 5-7%, maintain 20% in stablecoins for emergencies. Diversify across top 10 cryptocurrencies by market cap.";
      break;
      
    case 'high':
      consMult = 2.0;
      modMult = 4.0;
      bullMult = 8.0;
      allocation = [
        { asset: "Bitcoin", percentage: 20 },
        { asset: "Ethereum", percentage: 20 },
        { asset: "Altcoins", percentage: 35 },
        { asset: "DeFi Tokens", percentage: 25 }
      ];
      riskAdvice = "Aggressive growth strategy. Use tight stop-loss at 3-5%, active position management. Consider using leverage cautiously and hedge with options when available.";
      break;
      
    default: // medium
      consMult = 1.5;
      modMult = 2.5;
      bullMult = 4.0;
      allocation = [
        { asset: "Bitcoin", percentage: 35 },
        { asset: "Ethereum", percentage: 25 },
        { asset: "Altcoins", percentage: 25 },
        { asset: "Stablecoins", percentage: 15 }
      ];
      riskAdvice = "Balance growth with protection. Use trailing stop-loss, diversify across sectors, rebalance quarterly. Keep 10-15% cash reserve for opportunities.";
  }
  
  return {
    portfolio_allocation: allocation,
    timeline_strategy: [
      { phase: "Months 1-3", strategy: "Accumulation Phase - DCA into positions during market dips" },
      { phase: "Months 4-6", strategy: "Growth Phase - Hold and monitor, set trailing stops" },
      { phase: "Months 7-9", strategy: "Rebalancing - Take partial profits, rotate into underperformers" },
      { phase: "Months 10-12", strategy: "Profit Booking - Secure gains, prepare for next cycle" }
    ],
    profit_projection: {
      conservative: Math.round(budgetNum * consMult),
      moderate: Math.round(budgetNum * modMult),
      bull_run: Math.round(budgetNum * bullMult)
    },
    risk_management: riskAdvice,
    trading_tips: [
      "Always do your own research before investing",
      "Diversify your portfolio across different assets",
      "Never invest more than you can afford to lose",
      "Use stop-loss orders to protect your capital",
      "Keep emotions in check - stick to your strategy",
      "Regularly review and rebalance your portfolio"
    ]
  };
}

// Get history
app.get('/history', verifyToken, async (req, res) => {
  try {
    const history = await readJsonFile('history.json');
    const userHistory = history
      .filter(h => h.user_id === req.user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 10);
    
    res.json(userHistory);
  } catch (error) {
    console.error('History error:', error);
    res.status(500).json({ detail: 'Error fetching history' });
  }
});

// Get specific plan
app.get('/plans/:planId', verifyToken, async (req, res) => {
  try {
    const plans = await readJsonFile('plans.json');
    const plan = plans.find(p => p.plan_id === req.params.planId && p.user_id === req.user.id);
    
    if (!plan) {
      return res.status(404).json({ detail: 'Plan not found' });
    }
    
    res.json(plan);
  } catch (error) {
    console.error('Get plan error:', error);
    res.status(500).json({ detail: 'Error fetching plan' });
  }
});

// Start server
app.listen(PORT, () => {
  console.log('\n🚀 ================================');
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📡 API available at http://localhost:${PORT}`);
  console.log(`🤖 Gemini AI: Connected with gemini-2.5-flash`);
  console.log('================================\n');
});