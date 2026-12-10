import { supabase } from "../config/supabase.js";

export async function getJobs(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({ success: false, message: "Database is not configured." });
    }

    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function createJob(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({ success: false, message: "Database is not configured." });
    }

    const { title, description, required_skills, employment_type } = req.body;

    if (!title?.trim()) {
      return res.status(400).json({ success: false, message: "Job title is required." });
    }

    const { data, error } = await supabase
      .from("jobs")
      .insert([{
        title: title.trim(),
        description: description || "",
        required_skills: Array.isArray(required_skills) ? required_skills : [],
        employment_type: employment_type || "Full-time",
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
