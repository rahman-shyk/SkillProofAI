import { Router } from "express";
import healthRoutes from "./health.routes.js";
import jobsRoutes from "./jobs.routes.js";

const router = Router();

router.use("/health", healthRoutes);
router.use("/jobs", jobsRoutes);

// Add assessment, invitation, submission, candidate and evaluation routes here.

export default router;
