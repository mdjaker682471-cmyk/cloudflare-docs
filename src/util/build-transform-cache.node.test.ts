import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { BuildTransformCache } from "./build-transform-cache";

const tempDirs: string[] = [];

function makeTempRoot(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-docs-tcache-"));
	tempDirs.push(dir);
	fs.writeFileSync(path.join(dir, "package.json"), '{"name":"test"}\n');
	fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
	fs.writeFileSync(path.join(dir, "astro.config.ts"), "export default {};\n");
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop()!;
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe("BuildTransformCache", () => {
	test("persists entries across instances and preserves Date objects", () => {
		const root = makeTempRoot();
		const date = new Date("2026-12-03T00:00:00.000Z");

		const first = new BuildTransformCache(root);
		expect(first.get(["satteri-md", "a.mdx", "# hi"])).toBeUndefined();
		first.set(["satteri-md", "a.mdx", "# hi"], {
			code: "<h1>hi</h1>",
			metadata: { frontmatter: { date } },
		});
		first.flush();

		const second = new BuildTransformCache(root);
		const hit = second.get<{
			code: string;
			metadata: { frontmatter: { date: Date } };
		}>(["satteri-md", "a.mdx", "# hi"]);
		expect(hit?.code).toBe("<h1>hi</h1>");
		expect(hit?.metadata.frontmatter.date).toBeInstanceOf(Date);
		expect(hit?.metadata.frontmatter.date.toISOString()).toBe(
			date.toISOString(),
		);
	});

	test("invalidates cached entries when config or lockfile changes", () => {
		const root = makeTempRoot();

		const first = new BuildTransformCache(root);
		first.set(["mdx-rolldown", "0", "a.mdx", "# hi"], { code: "export {};" });
		first.flush();

		fs.writeFileSync(
			path.join(root, "astro.config.ts"),
			"export default { site: 'https://example.com' };\n",
		);

		const second = new BuildTransformCache(root);
		expect(second.get(["mdx-rolldown", "0", "a.mdx", "# hi"])).toBeUndefined();
	});

	test("prunes unaccessed entries on flush", () => {
		const root = makeTempRoot();

		const first = new BuildTransformCache(root);
		first.set(["k", "1"], "one");
		first.set(["k", "2"], "two");
		first.flush();

		const second = new BuildTransformCache(root);
		expect(second.get(["k", "1"])).toBe("one");
		second.flush();

		const third = new BuildTransformCache(root);
		expect(third.get(["k", "1"])).toBe("one");
		expect(third.get(["k", "2"])).toBeUndefined();
	});
});
