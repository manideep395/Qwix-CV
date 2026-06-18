// This file acts as a transformer utility using either Gemini or Groq API under the hood
import { callAI } from './aiClient';

export const transformText = async (text: string) => {
  try {
    console.log("Transforming text:", text);
    return await callAI(text);
  } catch (error) {
    console.error("Error in transformText:", error);
    return text; // Return original text if there's an error
  }
};

export const generateEmbedding = async (text: string) => {
  console.log("Generating embedding for:", text);
  // In a real implementation, this would return an actual embedding vector
  // For now, we'll return a mock embedding
  return new Float32Array(384).fill(0.1);
};

// Resume analysis function with improved error handling and detailed analysis
export const analyzeResume = async (resumeData: any, analysisType: 'general' | 'questions' = 'general') => {
  console.log(`Analyzing resume for ${analysisType} analysis:`, resumeData);
  
  let prompt = '';
  
  if (analysisType === 'general') {
    prompt = `
      You are a professional resume analyst with expertise in ATS optimization and career development.
      
      Analyze the following resume data and provide detailed professional feedback:
      
      Resume data:
      ${JSON.stringify(resumeData, null, 2)}
      
      Please provide:
      1. Overall resume strength score (out of 10)
      2. ATS compatibility assessment
      3. Key strengths (at least 3)
      4. Areas for improvement (at least 2)
      5. Specific actionable suggestions to enhance the resume
      
      Format your response clearly with headings and bullet points.
    `;
  } else {
    prompt = `
      You are an interview preparation expert specializing in job-specific interview preparation.
      
      Based on this resume, generate realistic interview questions and suggested answers:
      
      Resume data:
      ${JSON.stringify(resumeData, null, 2)}
      
      Please provide:
      1. 6-8 technical questions likely to be asked based on their skills and experience
      2. 3-4 behavioral questions relevant to their background
      3. For each question, provide a well-structured, concise sample answer based on their resume details
      
      Make the answers personalized to their specific experience as shown in the resume.
      Format answers in a way that's easy to read and practice from.
    `;
  }
  
  try {
    return await callAI(prompt);
  } catch (error) {
    console.error("Error analyzing resume:", error);
    throw error;
  }
};
