import os from "node:os";
import { access } from "node:fs/promises";
import { readText, runCommand } from "./native/helpers.js";

/**
 * @typedef {{
 *   platform?: NodeJS.Platform,
 *   release?: string,
 *   procVersion?: string | null,
 *   cgroup?: string | null,
 *   hasDockerEnv?: boolean,
 *   hasContainerEnv?: boolean,
 *   dmiText?: string,
 *   macCpuFeatures?: string,
 *   env?: Record<string, string | undefined>
 * }} EnvironmentSignals
 */

/**
 * Check whether a file path exists on disk.
 * @param {string} path
 * @returns {Promise<boolean>}
 */
async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Detect CI provider from standard environment variables.
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
function detectCiProvider(env) {
  if (env.GITHUB_ACTIONS) return "github-actions";
  if (env.GITLAB_CI) return "gitlab-ci";
  if (env.CIRCLECI) return "circleci";
  if (env.JENKINS_URL) return "jenkins";
  if (env.TRAVIS) return "travis-ci";
  if (env.BUILDKITE) return "buildkite";
  if (env.TF_BUILD) return "azure-pipelines";
  if (env.CI && env.CI !== "false" && env.CI !== "0") return "generic";
  return null;
}

/**
 * Detect container, WSL, VM/hypervisor, and CI flags from raw OS signals.
 * Pure function suitable for unit testing across all platforms.
 * @param {EnvironmentSignals} signals
 */
export function detectEnvironmentFromSignals(signals) {
  const platform = signals.platform ?? process.platform;
  const release = signals.release ?? "";
  const procVersion = signals.procVersion ?? "";
  const cgroup = signals.cgroup ?? "";
  const dmiText = (signals.dmiText ?? "").toLowerCase();
  const macCpuFeatures = (signals.macCpuFeatures ?? "").toUpperCase();
  const env = signals.env ?? {};

  /** @type {"docker" | "kubernetes" | "podman" | "lxc" | "containerd" | null} */
  let containerRuntime = null;
  if (env.KUBERNETES_SERVICE_HOST || /kubepods/i.test(cgroup)) {
    containerRuntime = "kubernetes";
  } else if (signals.hasDockerEnv || /docker/i.test(cgroup)) {
    containerRuntime = "docker";
  } else if (signals.hasContainerEnv || /libpod|podman/i.test(cgroup)) {
    containerRuntime = "podman";
  } else if (/containerd/i.test(cgroup)) {
    containerRuntime = "containerd";
  } else if (/\blxc\b/i.test(cgroup)) {
    containerRuntime = "lxc";
  }

  let isWsl = false;
  /** @type {1 | 2 | null} */
  let wslVersion = null;
  if (platform === "linux") {
    const combined = `${release}\n${procVersion}`;
    if (/microsoft-standard-wsl2|wsl2/i.test(combined)) {
      isWsl = true;
      wslVersion = 2;
    } else if (/microsoft|wsl/i.test(combined)) {
      isWsl = true;
      wslVersion = 1;
    }
  }

  /** @type {"vmware" | "virtualbox" | "kvm" | "qemu" | "hyper-v" | "xen" | "aws" | "gcp" | "azure" | "parallels" | null} */
  let hypervisor = null;
  if (dmiText.includes("vmware")) hypervisor = "vmware";
  else if (dmiText.includes("virtualbox") || dmiText.includes("innotek")) hypervisor = "virtualbox";
  else if (dmiText.includes("amazon ec2") || dmiText.includes("aws")) hypervisor = "aws";
  else if (dmiText.includes("google compute engine")) hypervisor = "gcp";
  else if (dmiText.includes("azure") || (dmiText.includes("microsoft corporation") && dmiText.includes("azure"))) hypervisor = "azure";
  else if (dmiText.includes("hyper-v") || dmiText.includes("virtual machine")) hypervisor = "hyper-v";
  else if (dmiText.includes("parallels")) hypervisor = "parallels";
  else if (dmiText.includes("xen")) hypervisor = "xen";
  else if (dmiText.includes("kvm")) hypervisor = "kvm";
  else if (dmiText.includes("qemu")) hypervisor = "qemu";
  else if (platform === "darwin" && /\bVMM\b/.test(macCpuFeatures)) hypervisor = "kvm";

  const ciProvider = detectCiProvider(env);

  return {
    isContainer: containerRuntime !== null,
    containerRuntime,
    isWsl,
    wslVersion,
    isVm: hypervisor !== null || isWsl,
    hypervisor,
    isCi: ciProvider !== null,
    ciProvider
  };
}

/**
 * Detect runtime environment: container (Docker/Kubernetes/Podman/LXC), WSL,
 * VM/hypervisor, CI provider, privilege level, shell, timezone, locale, and user.
 */
export async function getEnvironmentInfo() {
  const platform = process.platform;
  const release = os.release();

  let procVersion = null;
  let cgroup = null;
  let hasDockerEnv = false;
  let hasContainerEnv = false;
  let dmiText = "";
  let macCpuFeatures = "";

  if (platform === "linux") {
    const [pv, cg, dockerEnv, containerEnv, sysVendor, productName, boardVendor] = await Promise.all([
      readText("/proc/version"),
      readText("/proc/1/cgroup"),
      fileExists("/.dockerenv"),
      fileExists("/.containerenv"),
      readText("/sys/class/dmi/id/sys_vendor"),
      readText("/sys/class/dmi/id/product_name"),
      readText("/sys/class/dmi/id/board_vendor")
    ]);
    procVersion = pv;
    cgroup = cg;
    hasDockerEnv = dockerEnv;
    hasContainerEnv = containerEnv;
    dmiText = [sysVendor, productName, boardVendor].filter(Boolean).join(" ");
  } else if (platform === "darwin") {
    macCpuFeatures = await runCommand("sysctl", ["-n", "machdep.cpu.features"]).catch(() => "");
  }

  const detected = detectEnvironmentFromSignals({
    platform,
    release,
    procVersion,
    cgroup,
    hasDockerEnv,
    hasContainerEnv,
    dmiText,
    macCpuFeatures,
    env: process.env
  });

  let user = null;
  try {
    user = os.userInfo().username;
  } catch {
    user = process.env.USER ?? process.env.USERNAME ?? null;
  }

  let timezone = null;
  let locale = null;
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    timezone = resolved.timeZone || null;
    locale = resolved.locale || null;
  } catch {
    // ignore
  }

  return {
    ...detected,
    runtime: process.versions?.electron ? "electron" : "node",
    nodeVersion: process.versions?.node ?? null,
    platform,
    arch: process.arch,
    isElevated: typeof process.getuid === "function" ? process.getuid() === 0 : null,
    shell: process.env.SHELL ?? process.env.COMSPEC ?? null,
    timezone,
    locale,
    user
  };
}
