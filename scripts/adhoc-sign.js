// Apple silicon refuses to run unsigned apps. With no paid developer account, sign ad hoc.
const { execFileSync } = require("child_process");
exports.default = async ({ appOutDir, packager, arch }) => {
  if (arch !== 4) return; // only the merged universal app
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", `${appOutDir}/${packager.appInfo.productFilename}.app`], { stdio: "inherit" });
};
