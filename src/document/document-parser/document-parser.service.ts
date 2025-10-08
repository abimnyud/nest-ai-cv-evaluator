import { GoogleGenAI, SchemaUnion, Type } from '@google/genai';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  caseStudySchema,
  cvSchema,
  jobDescriptionSchema,
  projectReportSchema,
  scoringRubricSchema,
} from './schema/parsed-document.schema';

@Injectable()
export class DocumentParserService {
  constructor(private readonly config: ConfigService) {}

  async multiModal(
    file: Express.Multer.File,
    prompt: string,
    responseSchema: SchemaUnion,
  ) {
    const ai = new GoogleGenAI({
      apiKey: this.config.get<string>('GEMINI_API_KEY'),
    });

    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash-lite',
      contents: [
        {
          text: prompt,
        },
        {
          inlineData: {
            mimeType: 'application/pdf',
            data: file.buffer.toString('base64'),
          },
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema,
      },
    });

    return result;
  }

  async parseCVDocument(file: Express.Multer.File) {
    const responseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ['topic', 'content'],
      },
    };

    const result = await this.multiModal(
      file,
      `
        You are an expert technical recruiter tasked with parsing this candidate's CV into a structured format.
        Your goal is to extract the primary sections of the attached CV. For each section you identify, create a JSON object with two keys: "topic" and "content".
        1. The "topic" should be one of the following standardized names: "Profile", "Portfolio", "Contact Information", "Summary", "Work Experience", "Education", "Skills", "Projects", "Certifications", "Awards", "Honors", "Additional Information"
        2. The "content" should be the verbatim text from that section
      `,
      responseSchema,
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        "Failed to extract candidate's cv document",
      );
    }

    const { data, error } = cvSchema.safeParse(JSON.parse(result.text));

    if (error) {
      throw new InternalServerErrorException(
        "Error parsing candidate's cv document",
      );
    }

    return data;
  }

  async parseProjectReportDocument(file: Express.Multer.File) {
    const responseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ['topic', 'content'],
      },
    };

    const result = await this.multiModal(
      file,
      `
        You are an expert technical recruiter tasked with parsing this case study project report into a structured format.
        Your goal is to extract each sections of the attached document. For each section you identify, create a JSON object with two keys: "topic" and "content".
        1. The "topic" should be one represent each section that are semantically coherent
        2. The "content" should be the full section information
      `,
      responseSchema,
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        'Failed to extract project report document',
      );
    }

    const { data, error } = projectReportSchema.safeParse(
      JSON.parse(result.text),
    );

    if (error) {
      throw new InternalServerErrorException(
        'Error parsing project report document',
      );
    }

    return data;
  }

  async parseJobDescriptionDocument(file: Express.Multer.File) {
    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        jobTitle: {
          type: Type.STRING,
        },
        company: {
          type: Type.STRING,
        },
        description: {
          type: Type.OBJECT,
          properties: {
            descriptionDetail: {
              type: Type.STRING,
              nullable: false,
            },
            descriptionItems: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
              },
            },
          },
        },
        requirement: {
          type: Type.OBJECT,
          properties: {
            requirementDetail: {
              type: Type.STRING,
            },
            requirementItems: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
              },
            },
          },
        },
        benefits: {
          type: Type.ARRAY,
          items: {
            type: Type.STRING,
          },
        },
        additionalInformation: {
          type: Type.STRING,
          nullable: true,
        },
      },
      required: [
        'jobTitle',
        'company',
        'description',
        'requirement',
        'benefits',
      ],
    };

    const result = await this.multiModal(
      file,
      `
        You are an expert technical recruiter tasked with parsing this job description document. Your task is to extract key information from the provided document and structure it into structured format.
        The output JSON object should have the following keys: "jobTitle", "company", "description", "requirements", and "benefits".
        1. Find the job title and company name and place them in the 'jobTitle' and 'company' fields
        2. The 'description' field should contain information about the job, the role's responsibilities, and any work examples. Look for sections like "About the Job," "What You'll Do," or "Responsibilities"
        3. The 'requirements' field should contain information about the ideal candidate. Look for sections like "About You," "Who We're Looking For," or "Qualifications"
        4. The 'benefits' field should contain the list of perks and benefits. Look for sections like "Benefits & Perks" or "What We Offer"
        5. The value for each key should be the full text content from the corresponding section
      `,
      responseSchema,
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        'Failed to extract job description document',
      );
    }

    const { data, error } = jobDescriptionSchema.safeParse(
      JSON.parse(result.text),
    );

    if (error) {
      console.error(error);
      throw new InternalServerErrorException(
        'Error parsing job description document',
      );
    }

    return data;
  }

  async parseScoringRubricDocument(file: Express.Multer.File) {
    const rubricsSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          parameter: { type: Type.STRING, nullable: false },
          weight: { type: Type.INTEGER, nullable: false },
          description: { type: Type.STRING, nullable: false },
          scoringGuide: { type: Type.STRING, nullable: false },
        },
        required: ['parameter', 'weight', 'description', 'scoringGuide'],
      },
    };
    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        cvScoring: {
          type: Type.OBJECT,
          properties: {
            scale: {
              type: Type.OBJECT,
              properties: {
                min: {
                  type: Type.INTEGER,
                  nullable: false,
                },
                max: {
                  type: Type.INTEGER,
                  nullable: false,
                },
              },
              required: ['min', 'max'],
            },
            rubrics: rubricsSchema,
          },
          required: ['scale', 'rubrics'],
        },
        projectScoring: {
          type: Type.OBJECT,
          properties: {
            scale: {
              type: Type.OBJECT,
              properties: {
                min: {
                  type: Type.INTEGER,
                  nullable: false,
                },
                max: {
                  type: Type.INTEGER,
                  nullable: false,
                },
              },
              required: ['min', 'max'],
            },
            rubrics: rubricsSchema,
          },
          required: ['scale', 'rubrics'],
        },
        overallEvaluation: {
          type: Type.OBJECT,
          properties: {
            cvMatchRate: {
              type: Type.OBJECT,
              properties: {
                criteria: {
                  type: Type.STRING,
                },
              },
              required: ['criteria'],
            },
            projectScore: {
              type: Type.OBJECT,
              properties: {
                criteria: {
                  type: Type.STRING,
                },
              },
              required: ['criteria'],
            },
            overallSummary: {
              type: Type.OBJECT,
              properties: {
                criteria: {
                  type: Type.STRING,
                },
              },
              required: ['criteria'],
            },
          },
          required: ['cvMatchRate', 'projectScore', 'overallSummary'],
        },
      },
      required: ['cvScoring', 'projectScoring', 'overallEvaluation'],
    };

    const result = await this.multiModal(
      file,
      `
      You are an expert technical recruiter tasked with parsing this scoring rubrics document for candidate's cv and case study report into a structured format. 
      1. Extract three keys information on CV Match Evaluation as cvScoring, Project Deliverable Evaluation as projectScoring, and Overall Evaluation as overallEvaluation
      2. The output should be a JSON object with three keys: "cvScoring", "projectScoring", and "overallEvaluation"
      3. The value of "cvScoring" and "projectScoring" should be an object containing two keys: "scale" and "rubrics". 
      4. The "scale" key should contain an object with "min" and "max" values representing the scoring range parameter. 
      5. The "rubrics" key should contain an array of rubric objects, each with "description", "parameter", "scoringGuide", and "weight"
      6. The value of "overallEvaluation" should be an object containing three keys: "cvMatchRate", "projectScore", and "overallSummary". Each key should contain an object with a single key "criteria" that holds the evaluation criteria as a string
      7. Ensure the JSON structure is strictly followed as per the provided schema
      `,
      responseSchema,
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        'Failed to extract scoring rubric document',
      );
    }

    const { data, error } = scoringRubricSchema.safeParse(
      JSON.parse(result.text),
    );

    if (error) {
      console.error(error);
      throw new InternalServerErrorException(
        'Error parsing scoring rubric document',
      );
    }

    return data;
  }

  async parseCaseStudyDocument(file: Express.Multer.File) {
    const responseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ['topic', 'content'],
      },
    };

    const result = await this.multiModal(
      file,
      `
      You are an expert technical recruiter tasked with parsing this case study brief into a structured format. 
      1. This is a case study document for candidate's take home test project
      2. Extract each section of the document into it's respective content and topic
      3. Your response should be an array of object containing each section of the document
      `,
      responseSchema,
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        'Failed to extract case study document',
      );
    }

    const { data, error } = caseStudySchema.safeParse(JSON.parse(result.text));

    if (error) {
      throw new InternalServerErrorException(
        'Error parsing case study document',
      );
    }

    return data;
  }
}
