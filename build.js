
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const root = __dirname;
const output = path.join(root, "www");

// Files to copy from the main project
const files = [
  "index.html",
  "style.css",
  "script.js",
  "manifest.json",
  "service-worker.js"
];

async function build() {
  try {
    // Create www folder if it doesn't exist
    await fs.promises.mkdir(output, { recursive: true });

    // Copy main website files
    for (const file of files) {
      await fs.promises.copyFile(
        path.join(root, file),
        path.join(output, file)
      );
      console.log(`Copied: ${file}`);
    }

    // Copy assets folder
    const sourceAssets = path.join(root, "assets");
    const outputAssets = path.join(output, "assets");

    await fs.promises.rm(outputAssets, {
      recursive: true,
      force: true
    });

    await fs.promises.cp(sourceAssets, outputAssets, {
      recursive: true
    });

    console.log("Copied: assets/");
    await esbuild.build({
        entryPoints: [path.join(root, "android-back.js")],
        bundle: true,
        format: "esm",
        outfile: path.join(output, "android-back.js")
    });

    console.log("Built: android-back.js");
    await esbuild.build({
        entryPoints: [path.join(root, "android-pdf.js")],
        bundle: true,
        platform: "browser",
        format: "iife",
        outfile: path.join(root, "android-pdf.bundle.js")
    });

    await fs.promises.copyFile(
        path.join(root, "android-pdf.bundle.js"),
        path.join(output, "android-pdf.bundle.js")
    );

    console.log("Built: android-pdf.bundle.js");
    // Build website-only PDF generator
await esbuild.build({
    entryPoints: [path.join(root, "website-pdf.js")],
    bundle: true,
    platform: "browser",
    format: "iife",
    outfile: path.join(root, "website-pdf.bundle.js")
});

await fs.promises.copyFile(
    path.join(root, "website-pdf.bundle.js"),
    path.join(output, "website-pdf.bundle.js")
);

console.log("Built: website-pdf.bundle.js");

    await esbuild.build({
        entryPoints: [path.join(root, "platform.js")],
        bundle: true,
        platform: "browser",
        format: "iife",
        outfile: path.join(root, "platform.bundle.js")
    });

    await fs.promises.copyFile(
        path.join(root, "platform.bundle.js"),
        path.join(output, "platform.bundle.js")
    );

    console.log("Built: platform.bundle.js");

    console.log("\nProary build completed successfully!");
  } catch (error) {
    console.error("Build failed:", error.message);
    process.exitCode = 1;
  }
}

build();
