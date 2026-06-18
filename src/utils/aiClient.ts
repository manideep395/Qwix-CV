// Unified AI Client to dynamically toggle and fall back between Groq and Gemini APIs
// based on environment configuration and API health.

export const callAI = async (prompt: string, systemInstruction?: string): Promise<string> => {
  const groqKey = import.meta.env.VITE_GROQ_API_KEY;
  const geminiKey = import.meta.env.VITE_GEMINI_API_KEY;

  const callGemini = async (): Promise<string> => {
    const key = geminiKey;
    if (!key) {
      throw new Error("Gemini API key is not configured.");
    }
    
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: (systemInstruction ? systemInstruction + "\n\n" : "") + prompt }]
        }]
      })
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(`Gemini API error: ${err.error?.message || response.statusText}`);
    }

    const data = await response.json();
    return data.candidates[0].content.parts[0].text.trim();
  };

  const callGroq = async (): Promise<string> => {
    if (!groqKey || groqKey.includes("YOUR_")) {
      throw new Error("Groq API key is not configured or is invalid.");
    }

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${groqKey}`
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          ...(systemInstruction ? [{ role: "system", content: systemInstruction }] : []),
          { role: "user", content: prompt }
        ],
        temperature: 0.2
      })
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(`Groq API error: ${err.error?.message || response.statusText}`);
    }

    const data = await response.json();
    return data.choices[0].message.content.trim();
  };

  // Try calling Gemini first, with dynamic fallback to Groq if Gemini fails
  try {
    console.log("Attempting Gemini API request...");
    return await callGemini();
  } catch (geminiError) {
    console.warn("Gemini API call failed. Attempting fallback to Groq...", geminiError);
    
    // Check if a Groq key is provided
    if (groqKey && !groqKey.includes("YOUR_")) {
      try {
        console.log("Gemini failed. Initiating Groq API fallback request...");
        return await callGroq();
      } catch (groqError) {
        console.error("Groq API fallback also failed:", groqError);
        throw new Error(
          `Both AI services failed.\n` +
          `Gemini Error: ${geminiError instanceof Error ? geminiError.message : geminiError}\n` +
          `Groq Error: ${groqError instanceof Error ? groqError.message : groqError}`
        );
      }
    } else {
      // No Groq fallback is configured, so propagate original Gemini error
      console.warn("No fallback Groq API key configured. Propagating Gemini error.");
      throw geminiError;
    }
  }
};
