/**
 * Filesystem roots resolved once from the environment. Defaults preserve the
 * current host layout; Docker/containers can override every path without
 * editing source files.
 */
import { join } from "node:path";

export const REPO_ROOT = process.env.KAREN_REPO_ROOT ?? "/home/admin/karen";
export const DATA_DIR = process.env.KAREN_DATA_DIR ?? join(REPO_ROOT, "api", "data");
export const CONFIG_DIR = process.env.KAREN_CONFIG_DIR ?? join(REPO_ROOT, "api", "config");
export const VAULT_DIR = process.env.KAREN_VAULT_DIR ?? "/home/admin/models/karen-vault";
export const MODELS_DIR = process.env.KAREN_MODELS_DIR ?? "/home/admin/models";
export const BACKUPS_DIR = process.env.KAREN_BACKUPS_DIR ?? "/home/admin/karen-backups";
export const USERS_FILE = process.env.KAREN_USERS_FILE ?? join(MODELS_DIR, "karen-users.json");
export const ENV_FILE = process.env.KAREN_ENV_FILE ?? join(MODELS_DIR, "karen.env");
