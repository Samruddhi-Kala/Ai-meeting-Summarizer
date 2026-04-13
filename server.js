// server.js
const express = require('express');
const multer  = require('multer');
const cors    = require('cors');
const dotenv  = require('dotenv');
const path    = require('path');
const fs      = require('fs');
const Groq    = require('groq-sdk');

dotenv.config();

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// ─── Multer config ────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename:    (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = /\.(mp3|wav|m4a|ogg|webm|mp4|txt)$/i;
    const allowedMimeTypes  = /audio|video\/mp4|text/;
    if (
      allowedExtensions.test(path.extname(file.originalname)) ||
      allowedMimeTypes.test(file.mimetype)
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only audio and text files are allowed'));
    }
  }
});


// ═══════════════════════════════════════════════════════════════════════════════
// ROUTE 1 — Health check
// ═══════════════════════════════════════════════════════════════════════════════
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server running with Groq AI (free)!' });
});


// ═══════════════════════════════════════════════════════════════════════════════
// ROUTE 2 — Analyze transcript
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/analyze', async (req, res) => {
  const { transcript } = req.body;

  if (!transcript || transcript.trim().length < 20) {
    return res.status(400).json({ error: 'Transcript is too short or missing' });
  }

  const prompt = `You are an expert meeting analyst. Read the meeting transcript below and return a JSON object with exactly this structure. Return ONLY the raw JSON — no explanation, no markdown, no backticks.

{
  "summary": "A clear 2-3 paragraph summary covering what was discussed and the overall outcome.",
  "decisions": [
    "Decision 1 that was made",
    "Decision 2 that was made"
  ],
  "actions": [
    {
      "task": "Clear description of the task",
      "owner": "Full name of the responsible person",
      "priority": "High"
    }
  ],
  "email": "Subject: Meeting Follow-up\\n\\nHi team,\\n\\n[professional email summarizing the meeting, decisions made, and action items with owners]\\n\\nBest regards,\\n[Facilitator name]"
}

Rules:
- priority must be exactly one of: High, Medium, Low
- extract real names from the transcript for owners
- decisions should be specific and clear statements
- email should be polished and ready to send
- Return ONLY the raw JSON, nothing else

TRANSCRIPT:
${transcript}`;

  try {
    console.log('Sending to Groq, transcript length:', transcript.length);

    const response = await groq.chat.completions.create({
      model:       'llama-3.3-70b-versatile',
      temperature: 0.3,
      max_tokens:  2000,
      messages: [
        {
          role:    'system',
          content: 'You are a professional meeting analyst. Always respond with valid raw JSON only. Never include markdown formatting or backticks.'
        },
        {
          role:    'user',
          content: prompt
        }
      ]
    });

    const rawText = response.choices[0].message.content;
    console.log('Groq responded, parsing JSON...');

    let parsed;
    try {
      const cleaned = rawText
        .replace(/```json/g, '')
        .replace(/```/g, '')
        .trim();
      parsed = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error('JSON parse error. Raw:', rawText.substring(0, 300));
      return res.status(500).json({
        error: 'AI returned unexpected format. Please try again.'
      });
    }

    console.log('Analysis complete!');
    res.json(parsed);

  } catch (error) {
    console.error('Groq error:', error.message);

    if (error.message.includes('429') || error.message.includes('rate')) {
      return res.status(429).json({
        error: 'Rate limit hit. Wait 1 minute and try again.'
      });
    }

    res.status(500).json({ error: 'Analysis failed: ' + error.message });
  }
});


// ═══════════════════════════════════════════════════════════════════════════════
// ROUTE 3 — Transcribe audio using Groq Whisper
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No audio file uploaded' });
  }

  const filePath = req.file.path;

  try {
    console.log('Transcribing with Groq Whisper:', req.file.originalname);

    const transcription = await groq.audio.transcriptions.create({
      file:            fs.createReadStream(filePath),
      model:           'whisper-large-v3-turbo',
      language:        'en',
      response_format: 'json'
    });

    fs.unlinkSync(filePath);

    console.log('Transcription done! Length:', transcription.text.length);
    res.json({ transcript: transcription.text });

  } catch (error) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    console.error('Transcription error:', error.message);
    res.status(500).json({ error: 'Transcription failed: ' + error.message });
  }
});


// ═══════════════════════════════════════════════════════════════════════════════
// ROUTE 4 — Upload text file
// ═══════════════════════════════════════════════════════════════════════════════
app.post('/api/upload-text', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const filePath = req.file.path;

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    fs.unlinkSync(filePath);
    res.json({ transcript: content });
  } catch (error) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(500).json({ error: 'Could not read file: ' + error.message });
  }
});


// ─── Global error handler (catches multer errors too) ─────────────────────────
app.use((err, req, res, next) => {
  console.error('Global error:', err.message);
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: 'File upload error: ' + err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
});


// ─── Start server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('  AI Meeting Summarizer — Groq Edition (Free!)');
  console.log(`  Open: http://localhost:${PORT}`);
  console.log('  Model: llama-3.3-70b-versatile');
  console.log('  Audio: whisper-large-v3-turbo');
  console.log('');
});