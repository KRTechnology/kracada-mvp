"use server";

import { db } from "@/lib/db/drizzle";
import { users, experiences, cvs } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/auth";
import { revalidatePath } from "next/cache";

// Schema for profile update validation
const profileUpdateSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  phone: z.string().optional(),
  location: z.string().optional(),
  bio: z.string().optional(),
  website: z
    .string()
    .url("Please enter a valid URL")
    .optional()
    .or(z.literal("")),
  portfolio: z.string().optional(),
  yearsOfExperience: z.string().optional(),
});

// Schema for skills and job preferences update
const skillsPreferencesSchema = z.object({
  skills: z.array(z.string()).optional(),
  jobPreferences: z.array(z.string()).optional(),
});

// Schema for experience validation
const experienceSchema = z.object({
  jobTitle: z.string().min(1, "Job title is required"),
  employmentType: z.enum([
    "Full-time",
    "Part-time",
    "Contract",
    "Freelance",
    "Internship",
    "Temporary",
  ]),
  company: z.string().min(1, "Company is required"),
  currentlyWorking: z.boolean().default(false),
  startMonth: z.string().optional(),
  startYear: z.string().optional(),
  endMonth: z.string().optional(),
  endYear: z.string().optional(),
  description: z.string().optional(),
  skills: z.array(z.string()).optional(),
});

// Schema for experience update (includes id)
const experienceUpdateSchema = experienceSchema.extend({
  id: z.string().optional(),
});

// Schema for website and portfolio update validation
const websitePortfolioSchema = z.object({
  website: z
    .string()
    .url("Please enter a valid URL")
    .optional()
    .or(z.literal("")),
  portfolio: z.string().optional(),
});

export type ProfileUpdateData = z.infer<typeof profileUpdateSchema>;
export type SkillsPreferencesData = z.infer<typeof skillsPreferencesSchema>;
export type ExperienceData = z.infer<typeof experienceSchema>;
export type ExperienceUpdateData = z.infer<typeof experienceUpdateSchema>;
export type WebsitePortfolioData = z.infer<typeof websitePortfolioSchema>;

// Get current user
async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Not authenticated");
  }
  return session.user.id;
}

// Update user profile
export async function updateProfileAction(data: ProfileUpdateData) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    const validatedData = profileUpdateSchema.parse(data);

    // Update the user profile
    await db
      .update(users)
      .set({
        fullName: `${validatedData.firstName} ${validatedData.lastName}`.trim(),
        firstName: validatedData.firstName,
        lastName: validatedData.lastName,
        email: validatedData.email,
        phone: validatedData.phone || null,
        location: validatedData.location || null,
        bio: validatedData.bio || null,
        website: validatedData.website || null,
        portfolio: validatedData.portfolio || null,
        yearsOfExperience: validatedData.yearsOfExperience
          ? parseInt(validatedData.yearsOfExperience)
          : null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return { success: true, message: "Profile updated successfully" };
  } catch (error) {
    console.error("Profile update error:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return { success: false, message: "Failed to update profile" };
  }
}

// Update skills and job preferences
export async function updateSkillsPreferencesAction(
  data: SkillsPreferencesData
) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    const validatedData = skillsPreferencesSchema.parse(data);

    // Update the user skills and preferences
    await db
      .update(users)
      .set({
        skills: validatedData.skills
          ? JSON.stringify(validatedData.skills)
          : null,
        jobPreferences: validatedData.jobPreferences
          ? JSON.stringify(validatedData.jobPreferences)
          : null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return {
      success: true,
      message: "Skills and preferences updated successfully",
    };
  } catch (error) {
    console.error("Skills preferences update error:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return {
      success: false,
      message: "Failed to update skills and preferences",
    };
  }
}

// Update profile picture and CV
export async function updateFileUploadsAction(data: {
  profilePicture?: string | null;
  cv?: string | null;
}) {
  try {
    const userId = await getCurrentUser();

    const updateData: any = {
      updatedAt: new Date(),
    };

    // Only update fields that are provided in the data
    if (data.profilePicture !== undefined) {
      updateData.profilePicture = data.profilePicture;
    }
    if (data.cv !== undefined) {
      updateData.cv = data.cv;
    }

    // Update users table
    await db.update(users).set(updateData).where(eq(users.id, userId));

    // Handle CV updates in the cvs table
    if (data.cv !== undefined) {
      if (data.cv !== null) {
        // CV is being uploaded - create/update entry in cvs table
        // First, get user's full name for the default CV name
        const user = await db
          .select({ fullName: users.fullName })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);

        if (user.length > 0) {
          const fullName = user[0].fullName;
          const defaultCvName = `${fullName} Default CV`;

          // Check if user already has a default CV
          const existingDefaultCv = await db
            .select()
            .from(cvs)
            .where(and(eq(cvs.userId, userId), eq(cvs.isDefault, true)))
            .limit(1);

          if (existingDefaultCv.length > 0) {
            // Update existing default CV
            await db
              .update(cvs)
              .set({
                fileUrl: data.cv,
                updatedAt: new Date(),
              })
              .where(eq(cvs.id, existingDefaultCv[0].id));
          } else {
            // Create new default CV entry
            await db.insert(cvs).values({
              userId,
              name: defaultCvName,
              fileUrl: data.cv,
              isDefault: true,
            });
          }
        }
      } else {
        // CV is being removed (null) - remove the default CV from cvs table
        await db
          .delete(cvs)
          .where(and(eq(cvs.userId, userId), eq(cvs.isDefault, true)));
      }
    }

    revalidatePath("/dashboard");
    return { success: true, message: "Files updated successfully" };
  } catch (error) {
    console.error("File uploads update error:", error);
    return { success: false, message: "Failed to update files" };
  }
}

// Update employer profile picture only (no CV)
export async function updateEmployerProfilePictureAction(
  profilePicture: string | null
) {
  try {
    const userId = await getCurrentUser();

    await db
      .update(users)
      .set({
        profilePicture,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return { success: true, message: "Profile picture updated successfully" };
  } catch (error) {
    console.error("Employer profile picture update error:", error);
    return { success: false, message: "Failed to update profile picture" };
  }
}

// Update company logo
export async function updateCompanyLogoAction(companyLogo: string | null) {
  try {
    const userId = await getCurrentUser();

    await db
      .update(users)
      .set({
        companyLogo,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return { success: true, message: "Company logo updated successfully" };
  } catch (error) {
    console.error("Company logo update error:", error);
    return { success: false, message: "Failed to update company logo" };
  }
}

// Update employer profile data
export async function updateEmployerProfileAction(data: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  bio?: string | null;
  recruiterExperience?: string | null;
}) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    if (!data.firstName.trim() || !data.lastName.trim() || !data.email.trim()) {
      return {
        success: false,
        message: "First name, last name, and email are required",
      };
    }

    // Update the user profile
    await db
      .update(users)
      .set({
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        fullName: `${data.firstName.trim()} ${data.lastName.trim()}`.trim(),
        email: data.email.trim(),
        phone: data.phone || null,
        location: data.location || null,
        bio: data.bio || null,
        recruiterExperience: data.recruiterExperience || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return { success: true, message: "Profile updated successfully" };
  } catch (error) {
    console.error("Employer profile update error:", error);
    return { success: false, message: "Failed to update profile" };
  }
}

// Update employer company details
export async function updateEmployerCompanyDetailsAction(data: {
  companyName: string;
  companyDescription?: string | null;
  companyWebsite?: string | null;
  companyEmail?: string | null;
}) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    if (!data.companyName.trim()) {
      return {
        success: false,
        message: "Company name is required",
      };
    }

    // Update the user's company details
    await db
      .update(users)
      .set({
        companyName: data.companyName.trim(),
        companyDescription: data.companyDescription || null,
        companyWebsite: data.companyWebsite || null,
        companyEmail: data.companyEmail || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return { success: true, message: "Company details updated successfully" };
  } catch (error) {
    console.error("Employer company details update error:", error);
    return { success: false, message: "Failed to update company details" };
  }
}

// Create new experience
export async function createExperienceAction(data: ExperienceData) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    const validatedData = experienceSchema.parse(data);

    // Create the experience
    const [newExperience] = await db
      .insert(experiences)
      .values({
        userId,
        jobTitle: validatedData.jobTitle,
        employmentType: validatedData.employmentType,
        company: validatedData.company,
        currentlyWorking: validatedData.currentlyWorking,
        startMonth: validatedData.startMonth || null,
        startYear: validatedData.startYear || null,
        endMonth: validatedData.endMonth || null,
        endYear: validatedData.endYear || null,
        description: validatedData.description || null,
        skills: validatedData.skills
          ? JSON.stringify(validatedData.skills)
          : null,
      })
      .returning();

    revalidatePath("/dashboard");
    return {
      success: true,
      message: "Experience added successfully",
      data: {
        ...newExperience,
        skills: newExperience.skills ? JSON.parse(newExperience.skills) : [],
      },
    };
  } catch (error) {
    console.error("Experience creation error:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return { success: false, message: "Failed to add experience" };
  }
}

// Update existing experience
export async function updateExperienceAction(data: ExperienceUpdateData) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    const validatedData = experienceUpdateSchema.parse(data);

    if (!validatedData.id) {
      return { success: false, message: "Experience ID is required" };
    }

    // Update the experience
    const [updatedExperience] = await db
      .update(experiences)
      .set({
        jobTitle: validatedData.jobTitle,
        employmentType: validatedData.employmentType,
        company: validatedData.company,
        currentlyWorking: validatedData.currentlyWorking,
        startMonth: validatedData.startMonth || null,
        startYear: validatedData.startYear || null,
        endMonth: validatedData.endMonth || null,
        endYear: validatedData.endYear || null,
        description: validatedData.description || null,
        skills: validatedData.skills
          ? JSON.stringify(validatedData.skills)
          : null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(experiences.id, validatedData.id),
          eq(experiences.userId, userId)
        )
      )
      .returning();

    revalidatePath("/dashboard");
    return {
      success: true,
      message: "Experience updated successfully",
      data: {
        ...updatedExperience,
        skills: updatedExperience.skills
          ? JSON.parse(updatedExperience.skills)
          : [],
      },
    };
  } catch (error) {
    console.error("Experience update error:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return { success: false, message: "Failed to update experience" };
  }
}

// Delete experience
export async function deleteExperienceAction(experienceId: string) {
  try {
    const userId = await getCurrentUser();

    // Delete the experience
    await db
      .delete(experiences)
      .where(
        and(eq(experiences.id, experienceId), eq(experiences.userId, userId))
      );

    revalidatePath("/dashboard");
    return { success: true, message: "Experience deleted successfully" };
  } catch (error) {
    console.error("Experience deletion error:", error);
    return { success: false, message: "Failed to delete experience" };
  }
}

// Update website and portfolio
export async function updateWebsitePortfolioAction(data: WebsitePortfolioData) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    const validatedData = websitePortfolioSchema.parse(data);

    // Update the user website and portfolio
    await db
      .update(users)
      .set({
        website: validatedData.website || null,
        portfolio: validatedData.portfolio || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return {
      success: true,
      message: "Website and portfolio updated successfully",
    };
  } catch (error) {
    console.error("Website portfolio update error:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return {
      success: false,
      message: "Failed to update website and portfolio",
    };
  }
}

// Lightweight profile fetch for the dashboard shell.
// The layout only needs the banner fields and the setup flag, so it avoids
// loading the full profile + experiences on every dashboard navigation.
export async function getDashboardLayoutProfileAction() {
  try {
    const userId = await getCurrentUser();

    const user = await db
      .select({
        firstName: users.firstName,
        lastName: users.lastName,
        fullName: users.fullName,
        accountType: users.accountType,
        profilePicture: users.profilePicture,
        hasCompletedProfile: users.hasCompletedProfile,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user.length) {
      return { success: false, message: "User not found" };
    }

    const userData = user[0];
    let firstName = userData.firstName;
    let lastName = userData.lastName;

    if (!firstName && !lastName && userData.fullName) {
      const nameParts = userData.fullName.trim().split(" ");
      firstName = nameParts[0] || "";
      lastName = nameParts.slice(1).join(" ") || "";
    }

    return {
      success: true,
      data: {
        ...userData,
        firstName: firstName || "",
        lastName: lastName || "",
      },
    };
  } catch (error) {
    console.error("Get dashboard layout profile error:", error);
    return { success: false, message: "Failed to get dashboard profile" };
  }
}

// Get user profile data with experiences
export async function getUserProfileWithExperiencesAction() {
  try {
    const userId = await getCurrentUser();

    // Fetch user profile and experiences in parallel
    const [userResult, experiencesResult] = await Promise.all([
      db.select().from(users).where(eq(users.id, userId)).limit(1),
      db
        .select()
        .from(experiences)
        .where(eq(experiences.userId, userId))
        .orderBy(experiences.createdAt),
    ]);

    if (!userResult.length) {
      return { success: false, message: "User not found" };
    }

    const userData = userResult[0];
    // Never send the password hash to the client.
    const { passwordHash: _passwordHash, ...userDataWithoutPassword } = userData;

    // Parse JSON fields
    const skills = userData.skills ? JSON.parse(userData.skills) : [];
    const jobPreferences = userData.jobPreferences
      ? JSON.parse(userData.jobPreferences)
      : [];

    // Split fullName into firstName and lastName if they don't exist
    let firstName = userData.firstName;
    let lastName = userData.lastName;

    if (!firstName && !lastName && userData.fullName) {
      const nameParts = userData.fullName.trim().split(" ");
      firstName = nameParts[0] || "";
      lastName = nameParts.slice(1).join(" ") || "";
    }

    // Parse experiences skills
    const experiencesWithParsedSkills = experiencesResult.map((exp) => ({
      ...exp,
      skills: exp.skills ? JSON.parse(exp.skills) : [],
    }));

    return {
      success: true,
      data: {
        ...userDataWithoutPassword,
        firstName: firstName || "",
        lastName: lastName || "",
        skills,
        jobPreferences,
        accountType: userData.accountType,
        experiences: experiencesWithParsedSkills,
      },
    };
  } catch (error) {
    console.error("Get user profile with experiences error:", error);
    return {
      success: false,
      message: "Failed to get user profile with experiences",
    };
  }
}

// Get user profile data
export async function getUserProfileAction() {
  try {
    const userId = await getCurrentUser();

    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user.length) {
      return { success: false, message: "User not found" };
    }

    const userData = user[0];
    // Never send the password hash to the client.
    const { passwordHash: _passwordHash, ...userDataWithoutPassword } = userData;

    // Parse JSON fields
    const skills = userData.skills ? JSON.parse(userData.skills) : [];
    const jobPreferences = userData.jobPreferences
      ? JSON.parse(userData.jobPreferences)
      : [];

    // Split fullName into firstName and lastName if they don't exist
    let firstName = userData.firstName;
    let lastName = userData.lastName;

    if (!firstName && !lastName && userData.fullName) {
      const nameParts = userData.fullName.trim().split(" ");
      firstName = nameParts[0] || "";
      lastName = nameParts.slice(1).join(" ") || "";
    }

    return {
      success: true,
      data: {
        ...userDataWithoutPassword,
        firstName: firstName || "",
        lastName: lastName || "",
        skills,
        jobPreferences,
        accountType: userData.accountType,
      },
    };
  } catch (error) {
    console.error("Get user profile error:", error);
    return { success: false, message: "Failed to get user profile" };
  }
}

// Get user experiences
export async function getUserExperiencesAction() {
  try {
    const userId = await getCurrentUser();

    const userExperiences = await db
      .select()
      .from(experiences)
      .where(eq(experiences.userId, userId))
      .orderBy(experiences.createdAt);

    // Parse JSON fields
    const experiencesWithParsedSkills = userExperiences.map((exp) => ({
      ...exp,
      skills: exp.skills ? JSON.parse(exp.skills) : [],
    }));

    return {
      success: true,
      data: experiencesWithParsedSkills,
    };
  } catch (error) {
    console.error("Get user experiences error:", error);
    return { success: false, message: "Failed to get user experiences" };
  }
}

// Mark profile as completed
export async function markProfileCompletedAction() {
  try {
    const userId = await getCurrentUser();

    await db
      .update(users)
      .set({
        hasCompletedProfile: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/dashboard");
    return { success: true, message: "Profile marked as completed" };
  } catch (error) {
    console.error("Mark profile completed error:", error);
    return { success: false, message: "Failed to mark profile as completed" };
  }
}

// CV management actions

// Schema for CV validation
const cvSchema = z.object({
  name: z
    .string()
    .min(1, "CV name is required")
    .max(255, "CV name is too long"),
  fileUrl: z.string().url("Invalid file URL"),
  isDefault: z.boolean().default(false),
});

export type CVData = z.infer<typeof cvSchema>;

// Add new CV
export async function addCVAction(data: CVData) {
  try {
    const userId = await getCurrentUser();

    // Validate the data
    const validatedData = cvSchema.parse(data);

    // Check if user has any existing CVs
    const existingCVs = await db
      .select()
      .from(cvs)
      .where(eq(cvs.userId, userId));

    // If this is the first CV or user explicitly sets it as default, make it default
    let shouldBeDefault = validatedData.isDefault || existingCVs.length === 0;

    // If this CV should be default, unset all other default CVs for this user
    if (shouldBeDefault) {
      await db
        .update(cvs)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(and(eq(cvs.userId, userId), eq(cvs.isDefault, true)));
    }

    // Create the new CV
    const [newCV] = await db
      .insert(cvs)
      .values({
        userId,
        name: validatedData.name,
        fileUrl: validatedData.fileUrl,
        isDefault: shouldBeDefault,
      })
      .returning();

    // Update the users table CV column if this becomes the default
    if (shouldBeDefault) {
      await db
        .update(users)
        .set({ cv: validatedData.fileUrl, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    revalidatePath("/dashboard");
    return {
      success: true,
      message: shouldBeDefault
        ? "CV added successfully and set as default"
        : "CV added successfully",
      data: newCV,
    };
  } catch (error) {
    console.error("Add CV error:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return { success: false, message: "Failed to add CV" };
  }
}

// Get user CVs
export async function getUserCVsAction() {
  try {
    const userId = await getCurrentUser();

    const userCVs = await db
      .select()
      .from(cvs)
      .where(eq(cvs.userId, userId))
      .orderBy(cvs.createdAt);

    return {
      success: true,
      data: userCVs,
    };
  } catch (error) {
    console.error("Get user CVs error:", error);
    return { success: false, message: "Failed to get user CVs" };
  }
}

// Update CV
export async function updateCVAction(cvId: string, data: Partial<CVData>) {
  try {
    const userId = await getCurrentUser();

    // If this CV is being set as default, unset all other default CVs
    if (data.isDefault) {
      await db
        .update(cvs)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(and(eq(cvs.userId, userId), eq(cvs.isDefault, true)));

      // Update the users table CV column if this becomes the new default
      if (data.fileUrl) {
        await db
          .update(users)
          .set({ cv: data.fileUrl, updatedAt: new Date() })
          .where(eq(users.id, userId));
      }
    }

    // Update the CV
    const [updatedCV] = await db
      .update(cvs)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(and(eq(cvs.id, cvId), eq(cvs.userId, userId)))
      .returning();

    if (!updatedCV) {
      return { success: false, message: "CV not found" };
    }

    revalidatePath("/dashboard");
    return {
      success: true,
      message: "CV updated successfully",
      data: updatedCV,
    };
  } catch (error) {
    console.error("Update CV error:", error);
    return { success: false, message: "Failed to update CV" };
  }
}

// Delete CV
export async function deleteCVAction(cvId: string) {
  try {
    const userId = await getCurrentUser();

    // Get the CV to check if it's the default
    const cvToDelete = await db
      .select()
      .from(cvs)
      .where(and(eq(cvs.id, cvId), eq(cvs.userId, userId)))
      .limit(1);

    if (!cvToDelete.length) {
      return { success: false, message: "CV not found" };
    }

    const isDefault = cvToDelete[0].isDefault;

    // Delete the CV
    await db.delete(cvs).where(and(eq(cvs.id, cvId), eq(cvs.userId, userId)));

    // If the deleted CV was the default, clear the users table CV column
    if (isDefault) {
      await db
        .update(users)
        .set({ cv: null, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    revalidatePath("/dashboard");
    return { success: true, message: "CV deleted successfully" };
  } catch (error) {
    console.error("Delete CV error:", error);
    return { success: false, message: "Failed to delete CV" };
  }
}
