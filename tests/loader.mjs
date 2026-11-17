// Lets plain Node (--experimental-strip-types) resolve the project's "@/..." imports in tests.
import { register } from "node:module";
register("./resolve-alias.mjs", import.meta.url);
