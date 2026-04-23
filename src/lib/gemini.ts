import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.warn("GEMINI_API_KEY is not set. AI features might be limited.");
}

export const ai = new GoogleGenAI({ apiKey: apiKey || "" });

export async function askEcoBot(prompt: string, context: string) {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Tu es EcoBot, un assistant intelligent pour l'application EcoSignal à Bukavu. 
      Utilise les données suivantes pour répondre à l'utilisateur : 
      ${context}
      
      Question de l'utilisateur : ${prompt}`,
    });
    return response.text;
  } catch (error) {
    console.error("AI Error:", error);
    return "Désolé, je rencontre une difficulté technique pour analyser les données en ce moment.";
  }
}
