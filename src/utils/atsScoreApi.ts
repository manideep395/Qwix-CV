// This file contains API functions for ATS scoring using Google Gemini or Groq API via a unified client
import { callAI } from './aiClient';

export interface ATSScoreData {
  overallScore: number;
  keywordScore: number;
  formatScore: number;
  contentScore: number;
  suggestions: string[];
  jobMatch: string;
}

/**
 * Ensure text is limited to exactly 4 lines or fewer
 */
const limitToFourLines = (text: string): string => {
  const lines = text.split('\n');
  if (lines.length <= 4) return text;
  return lines.slice(0, 4).join('\n');
};

/**
 * Calculate accurate ATS scores based on structural parsing (aligned with online ATS checkers)
 */
export const calculateAccurateATSScore = (resumeData: any): ATSScoreData => {
  const { personalInfo = {}, education = [], experience = [], skills = {}, objective = "", projects = [] } = resumeData;

  // 1. Contact Information Integrity (10% total)
  let contactScore = 0;
  if (personalInfo.firstName && personalInfo.lastName) contactScore += 2;
  if (personalInfo.email && personalInfo.email.includes("@")) contactScore += 2;
  if (personalInfo.phone && personalInfo.phone.trim().length > 5) contactScore += 2;
  if (personalInfo.location && personalInfo.location.trim().length > 3) contactScore += 2;
  if (personalInfo.linkedinUrl && personalInfo.linkedinUrl.includes("linkedin.com")) contactScore += 1;
  if (personalInfo.githubUrl && personalInfo.githubUrl.includes("github.com")) contactScore += 1;
  
  contactScore = contactScore * 10; // Normalize to 0-100 scale

  // 2. Sections Present Check (15% total)
  let sectionsScore = 0;
  if (objective && objective.trim().length > 30) sectionsScore += 25;
  if (experience && experience.length > 0) {
    // Check if experiences have descriptions
    const hasDescriptions = experience.every((exp: any) => exp.description && exp.description.trim().length > 20);
    sectionsScore += hasDescriptions ? 25 : 10;
  }
  if (education && education.length > 0) sectionsScore += 25;
  if (skills && (skills.technical || skills.professional || skills.soft)) sectionsScore += 25;

  // 3. Keyword Matching (35% total) - Stricter scale
  const allSkills = [skills.professional, skills.technical, skills.soft].filter(Boolean).join(', ');
  const skillList = allSkills.split(/[,;]\s*/).filter(s => s.trim().length > 0);
  
  // Stricter mapping: need at least 18 skills to score 90+ on keywords
  let keywordScore = Math.round(Math.min(100, Math.max(20, (skillList.length / 18) * 85)));

  // Job title correlation matching
  const jobTitleLower = (personalInfo.jobTitle || "").toLowerCase();
  let matchedKeywords = 0;
  const devKeywords = ["javascript", "typescript", "react", "node", "html", "css", "git", "api", "database", "sql", "testing"];
  const dataKeywords = ["python", "sql", "pandas", "numpy", "machine learning", "statistics", "data", "tableau", "power bi"];
  const designKeywords = ["figma", "ui", "ux", "wireframe", "prototype", "design", "adobe", "research"];
  
  const skillsLower = allSkills.toLowerCase();
  if (jobTitleLower.includes("developer") || jobTitleLower.includes("engineer") || jobTitleLower.includes("programmer") || jobTitleLower.includes("frontend") || jobTitleLower.includes("backend")) {
    devKeywords.forEach(kw => { if (skillsLower.includes(kw)) matchedKeywords++; });
    keywordScore += Math.min(15, matchedKeywords * 2);
  } else if (jobTitleLower.includes("data") || jobTitleLower.includes("analyst") || jobTitleLower.includes("scientist")) {
    dataKeywords.forEach(kw => { if (skillsLower.includes(kw)) matchedKeywords++; });
    keywordScore += Math.min(15, matchedKeywords * 2);
  } else if (jobTitleLower.includes("design") || jobTitleLower.includes("ux") || jobTitleLower.includes("ui")) {
    designKeywords.forEach(kw => { if (skillsLower.includes(kw)) matchedKeywords++; });
    keywordScore += Math.min(15, matchedKeywords * 2);
  }
  keywordScore = Math.round(Math.min(100, keywordScore));

  // 4. Content Score (Quality, Outcomes, Metrics) (35% total) - Extremely Strict
  let contentScore = 20; // Lower base score to penalize weak resumes
  
  // Check for metrics/numbers in experiences or projects
  let numberCount = 0;
  const numRegex = /\b\d+(%|\+)?\b/g;
  
  experience.forEach((exp: any) => {
    if (exp.description) {
      const matches = exp.description.match(numRegex);
      if (matches) numberCount += matches.length;
    }
  });
  projects.forEach((proj: any) => {
    if (proj.description) {
      const matches = proj.description.match(numRegex);
      if (matches) numberCount += matches.length;
    }
  });

  // Award points for quantifiable achievements (numbers/metrics)
  contentScore += Math.min(40, numberCount * 10);

  // Action verbs check
  const actionVerbs = ["led", "developed", "created", "managed", "built", "designed", "implemented", "optimized", "solved", "analyzed", "established", "increased", "reduced", "facilitated"];
  let actionVerbCount = 0;
  const descText = [...experience.map(e => e.description || ""), ...projects.map(p => p.description || "")].join(" ").toLowerCase();
  actionVerbs.forEach(verb => {
    if (descText.includes(verb)) actionVerbCount++;
  });
  contentScore += Math.min(20, actionVerbCount * 5);
  
  // CAP content score at 50 if there are zero quantifiable metrics.
  // This matches professional checkers which penalize lack of business outcomes.
  if (numberCount === 0) {
    contentScore = Math.min(50, contentScore);
  }
  
  // Deduct if description length is too short (less than 120 characters average)
  let totalDescLength = 0;
  experience.forEach((exp: any) => { if (exp.description) totalDescLength += exp.description.length; });
  const avgDescLength = experience.length > 0 ? totalDescLength / experience.length : 0;
  if (avgDescLength > 0 && avgDescLength < 150) {
    contentScore = Math.max(15, contentScore - 15);
  }

  contentScore = Math.round(Math.min(100, contentScore));

  // 5. Format Score (Readability) (20% total)
  let formatScore = 70; // Lower base
  
  // Check if bullet point layout markers are present in descriptions
  let hasBullets = false;
  experience.forEach((exp: any) => {
    if (exp.description && (exp.description.includes("-") || exp.description.includes("•") || exp.description.includes("*") || exp.description.includes("\n"))) {
      hasBullets = true;
    }
  });
  
  if (experience.length > 0 && !hasBullets) {
    formatScore -= 25; // Massive penalty for lack of lists/bullet styles
  }

  // Deduct if description paragraphs are too long
  let hasTooLongDescription = false;
  experience.forEach((exp: any) => {
    if (exp.description && exp.description.length > 800) hasTooLongDescription = true;
  });
  if (hasTooLongDescription) formatScore -= 15;

  // Deduct if phone contains no numbers
  if (personalInfo.phone && !/\d/.test(personalInfo.phone)) formatScore -= 15;
  
  formatScore = Math.round(Math.min(100, Math.max(30, formatScore)));

  // Calculate Weighted Overall Score
  // Keywords: 35%, Content: 35%, Format: 20%, Contact details: 10%
  const overallScore = Math.round(
    (keywordScore * 0.35) + 
    (contentScore * 0.35) + 
    (formatScore * 0.20) + 
    (contactScore * 0.10)
  );

  // Compile detailed, targeted suggestions based on deficiencies
  const suggestions: string[] = [];
  if (contactScore < 80) {
    suggestions.push("Ensure your contact info is complete, including email, phone, location, and LinkedIn URL.");
  }
  if (!objective || objective.trim().length < 15) {
    suggestions.push("Add a professional Career Objective or Summary at the top of your resume.");
  }
  if (experience.length === 0) {
    suggestions.push("Add at least one professional work experience entry to display career history.");
  }
  if (skillList.length < 8) {
    suggestions.push("List more skills (aim for 8 to 20 skills categorized under Technical, Professional, and Soft skills).");
  }
  if (numberCount < 2) {
    suggestions.push("Quantify your achievements! Add metrics, numbers, and percentages (e.g. 'improved performance by 25%') to your bullet points.");
  }
  if (actionVerbCount < 3) {
    suggestions.push("Begin work experience bullet points with strong action verbs (e.g. 'Led', 'Implemented', 'Optimized').");
  }
  if (hasTooLongDescription) {
    suggestions.push("Format your work experience using concise bullet points instead of long paragraphs to improve ATS parsing.");
  }
  
  if (suggestions.length === 0) {
    suggestions.push("Great job! Your resume format, keyword density, and layout are highly optimized for automated screening.");
    suggestions.push("Review specific keywords from target job descriptions to customize your resume further.");
  }

  // Ensure minimum length
  while (suggestions.length < 3) {
    suggestions.push("Add industry-recognized certifications to your resume to increase credibility.");
  }

  const jobTitle = personalInfo.jobTitle || "Professional";

  return {
    overallScore,
    keywordScore,
    formatScore,
    contentScore,
    suggestions: suggestions.slice(0, 5),
    jobMatch: `This resume matches well with roles requiring a ${jobTitle}. Highlight key skills like ${skillList.slice(0, 4).join(', ') || 'listed in your skills section'} to enhance matches.`
  };
};

/**
 * Generate ATS score for a resume
 */
export const generateATSScore = async (resumeData: any, currentStep: string = "general"): Promise<ATSScoreData> => {
  const accurateData = calculateAccurateATSScore(resumeData);
  const { personalInfo, education, experience, skills, objective } = resumeData;
  
  // Format resume data as text for analysis
  const resumeText = `
    ${personalInfo.firstName} ${personalInfo.lastName}
    ${personalInfo.jobTitle}
    ${personalInfo.email} | ${personalInfo.phone} | ${personalInfo.location}
    ${personalInfo.linkedinUrl ? `LinkedIn: ${personalInfo.linkedinUrl}` : ''}
    ${personalInfo.githubUrl ? `GitHub: ${personalInfo.githubUrl}` : ''}

    OBJECTIVE
    ${objective}

    SKILLS
    Professional: ${skills.professional}
    Technical: ${skills.technical}
    Soft: ${skills.soft}

    EXPERIENCE
    ${experience.map((exp: any) => `
    ${exp.jobTitle} at ${exp.companyName}
    ${exp.startDate} - ${exp.endDate || 'Present'}
    ${exp.description}
    `).join('\n')}

    EDUCATION
    ${education.map((edu: any) => `
    ${edu.degree} from ${edu.school}
    Graduated: ${edu.graduationDate}
    ${edu.score ? `GPA/Score: ${edu.score}` : ''}
    `).join('\n')}
  `;

  let stepInstruction = "";
  if (currentStep === "personal") {
    stepInstruction = "\nFocus suggestions primarily on the Personal Details section (contact info, links, location compatibility, professional title presentation).";
  } else if (currentStep === "education") {
    stepInstruction = "\nFocus suggestions primarily on the Education section (degree relevance, naming, graduation details, score presentation).";
  } else if (currentStep === "experience") {
    stepInstruction = "\nFocus suggestions primarily on the Professional Experience section (quantifiable impact, action verbs, role descriptions, formatting).";
  } else if (currentStep === "projects") {
    stepInstruction = "\nFocus suggestions primarily on the Projects section (complexity, technologies used, title clarity, outcomes).";
  } else if (currentStep === "skills") {
    stepInstruction = "\nFocus suggestions primarily on the Skills section (keyword matching, categorization of technical vs soft vs professional skills).";
  } else if (currentStep === "objectives") {
    stepInstruction = "\nFocus suggestions primarily on the Career Objective section (clarity, impact, line length compliance, target alignment).";
  }

  const prompt = `
    You are an expert ATS (Applicant Tracking System) analyzer. Review the following resume and provide a detailed analysis:

    ${resumeText}

    Analyze this resume for:
    1. Overall ATS compatibility (score 1-100)
    2. Keyword relevance and density (score 1-100)
    3. Format and structure clarity (score 1-100)
    4. Content quality and impact (score 1-100)
    5. List 3-5 specific improvement suggestions. ${stepInstruction}
    6. Job match description (one short paragraph about what jobs this resume is best suited for)

    Current parsed score guidelines for this resume are:
    - Overall Compatibility: ${accurateData.overallScore}
    - Keyword Score: ${accurateData.keywordScore}
    - Format Score: ${accurateData.formatScore}
    - Content Score: ${accurateData.contentScore}

    Return ONLY JSON data in this exact format:
    {
      "overallScore": number,
      "keywordScore": number,
      "formatScore": number,
      "contentScore": number,
      "suggestions": [string, string, string],
      "jobMatch": string
    }
  `;

  try {
    const textResponse = await callAI(prompt);
    
    try {
      const jsonMatch = textResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const scoreData = JSON.parse(jsonMatch[0]);
        return {
          overallScore: scoreData.overallScore || accurateData.overallScore,
          keywordScore: scoreData.keywordScore || accurateData.keywordScore,
          formatScore: scoreData.formatScore || accurateData.formatScore,
          contentScore: scoreData.contentScore || accurateData.contentScore,
          suggestions: scoreData.suggestions || accurateData.suggestions,
          jobMatch: limitToFourLines(scoreData.jobMatch) || accurateData.jobMatch
        };
      }
    } catch (parseError) {
      console.error("Error parsing ATS score data:", parseError);
    }
    
    return accurateData;
  } catch (error) {
    console.error("Error generating ATS score:", error);
    return accurateData;
  }
};
