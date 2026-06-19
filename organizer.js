const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_GROUPS = [
  {
    name: "图片",
    icon: "image",
    extensions: [".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".svg", ".bmp", ".tiff"]
  },
  {
    name: "视频",
    icon: "video",
    extensions: [".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"]
  },
  {
    name: "音频",
    icon: "audio",
    extensions: [".mp3", ".wav", ".aac", ".flac", ".m4a", ".ogg"]
  },
  {
    name: "文档",
    icon: "document",
    extensions: [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".rtf", ".pages", ".numbers", ".key"]
  },
  {
    name: "压缩包",
    icon: "archive",
    extensions: [".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz"]
  },
  {
    name: "代码",
    icon: "code",
    extensions: [".js", ".jsx", ".ts", ".tsx", ".py", ".java", ".c", ".h", ".cpp", ".go", ".rs", ".swift", ".html", ".css", ".json", ".xml", ".yaml", ".yml", ".sh", ".sql"]
  },
  {
    name: "其他",
    icon: "other",
    extensions: []
  }
];

const DEFAULT_GROUP_NAMES = new Set(DEFAULT_GROUPS.map((group) => group.name));
const INVALID_GROUP_NAMES = new Set([".", ".."]);

function defaultConfig() {
  return {
    customGroups: [],
    collapsedGroups: {},
    groupViews: {},
    groupDirectories: {},
    lockedGroups: {},
    groupFileOrders: {}
  };
}

function isHidden(name) {
  return name.startsWith(".");
}

function validateGroupName(rawName) {
  const name = String(rawName || "").trim();
  if (!name) {
    throw new Error("分组名称不能为空");
  }
  if (INVALID_GROUP_NAMES.has(name) || name.includes("/") || name.includes("\\") || name.includes("\0")) {
    throw new Error("分组名称包含非法字符");
  }
  if (name.length > 40) {
    throw new Error("分组名称不能超过 40 个字符");
  }
  return name;
}

function isDirectChild(parent, child) {
  return path.dirname(path.resolve(child)) === path.resolve(parent);
}

function classifyFile(fileName) {
  const extension = path.extname(fileName).toLowerCase();
  const matched = DEFAULT_GROUPS.find(
    (group) => group.name !== "其他" && group.extensions.includes(extension)
  );
  return matched ? matched.name : "其他";
}

function uniqueDestination(targetDirectory, fileName, exists = fs.existsSync) {
  const parsed = path.parse(fileName);
  let candidate = path.join(targetDirectory, fileName);
  let suffix = 1;

  while (exists(candidate)) {
    candidate = path.join(targetDirectory, `${parsed.name} (${suffix})${parsed.ext}`);
    suffix += 1;
  }
  return candidate;
}

function safeReadConfig(configPath) {
  try {
    if (!fs.existsSync(configPath)) {
      return { config: defaultConfig(), warning: "" };
    }
    const raw = fs.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw);
    const customGroups = Array.isArray(parsed.customGroups)
      ? [...new Set(parsed.customGroups.map(validateGroupName))]
      : [];
    const collapsedGroups =
      parsed.collapsedGroups && typeof parsed.collapsedGroups === "object"
        ? parsed.collapsedGroups
        : {};
    const groupViews =
      parsed.groupViews && typeof parsed.groupViews === "object"
        ? parsed.groupViews
        : {};
    const rawGroupDirectories =
      parsed.groupDirectories && typeof parsed.groupDirectories === "object"
        ? parsed.groupDirectories
        : {};
    const groupDirectories = Object.fromEntries(
      customGroups
        .filter(
          (name) =>
            typeof rawGroupDirectories[name] === "string" &&
            path.isAbsolute(rawGroupDirectories[name])
        )
        .map((name) => [name, path.resolve(rawGroupDirectories[name])])
    );
    const lockedGroups =
      parsed.lockedGroups && typeof parsed.lockedGroups === "object"
        ? parsed.lockedGroups
        : {};
    const groupFileOrders =
      parsed.groupFileOrders && typeof parsed.groupFileOrders === "object"
        ? parsed.groupFileOrders
        : {};

    return {
      config: {
        customGroups,
        collapsedGroups,
        groupViews,
        groupDirectories,
        lockedGroups,
        groupFileOrders
      },
      warning: ""
    };
  } catch {
    return {
      config: defaultConfig(),
      warning: "配置文件无法读取，已使用默认设置"
    };
  }
}

function writeConfig(configPath, config) {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const temporaryPath = `${configPath}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(config, null, 2), "utf8");
  fs.renameSync(temporaryPath, configPath);
}

function listVisibleEntries(directory) {
  if (!fs.existsSync(directory)) {
    return [];
  }

  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) =>
        !isHidden(entry.name) &&
        (entry.isFile() || entry.isDirectory()) &&
        !entry.isSymbolicLink()
    )
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
}

class DesktopOrganizer {
  constructor(desktopPath, configPath) {
    this.desktopPath = path.resolve(desktopPath);
    this.configPath = configPath;
    const loaded = safeReadConfig(configPath);
    this.config = loaded.config;
    this.warning = loaded.warning;
  }

  getGroupNames() {
    return [...DEFAULT_GROUPS.map((group) => group.name), ...this.config.customGroups];
  }

  getGroupDirectory(groupName) {
    const validName = validateGroupName(groupName);
    if (!this.getGroupNames().includes(validName)) {
      throw new Error("分组不存在");
    }
    const configuredDirectory = this.config.groupDirectories[validName];
    if (configuredDirectory && path.isAbsolute(configuredDirectory)) {
      return path.resolve(configuredDirectory);
    }
    const directory = path.resolve(this.desktopPath, validName);
    if (!isDirectChild(this.desktopPath, directory)) {
      throw new Error("分组路径不安全");
    }
    return directory;
  }

  saveConfig() {
    writeConfig(this.configPath, this.config);
  }

  getGroupFiles(groupName) {
    const files = listVisibleEntries(this.getGroupDirectory(groupName));
    const available = new Set(files);
    const savedOrder = Array.isArray(this.config.groupFileOrders[groupName])
      ? this.config.groupFileOrders[groupName]
      : [];
    const ordered = savedOrder.filter((fileName) => available.delete(fileName));
    return [...ordered, ...files.filter((fileName) => available.has(fileName))];
  }

  getState() {
    fs.mkdirSync(this.desktopPath, { recursive: true });
    const groups = this.getGroupNames()
      .filter((name) => {
        const directory = this.getGroupDirectory(name);
        return this.config.customGroups.includes(name) || fs.existsSync(directory);
      })
      .map((name) => {
      const defaultGroup = DEFAULT_GROUPS.find((group) => group.name === name);
      return {
        name,
        icon: defaultGroup?.icon || "custom",
        custom: !DEFAULT_GROUP_NAMES.has(name),
        collapsed: Boolean(this.config.collapsedGroups[name]),
        locked: Boolean(this.config.lockedGroups[name]),
        directory: this.getGroupDirectory(name),
        view: this.config.groupViews[name] || null,
        files: this.getGroupFiles(name)
      };
    });

    const looseFiles = fs
      .readdirSync(this.desktopPath, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !isHidden(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, "zh-CN"));

    const warning = this.warning;
    this.warning = "";
    return { groups, looseFiles, warning };
  }

  createGroup(rawName, rawParentDirectory = this.desktopPath) {
    const name = validateGroupName(rawName);
    if (this.getGroupNames().includes(name)) {
      throw new Error("这个分组已经存在");
    }
    const parentDirectory = path.resolve(String(rawParentDirectory || this.desktopPath));
    if (!fs.existsSync(parentDirectory) || !fs.statSync(parentDirectory).isDirectory()) {
      throw new Error("选择的存放位置不存在");
    }
    const folderName = `.desk-nest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const directory = path.resolve(parentDirectory, folderName);
    if (fs.existsSync(directory)) {
      throw new Error("该位置已存在同名文件或文件夹");
    }
    fs.mkdirSync(directory);
    this.config.customGroups.push(name);
    this.config.groupDirectories[name] = directory;
    this.saveConfig();
    return this.getState();
  }

  toggleGroup(rawName) {
    const name = validateGroupName(rawName);
    if (!this.getGroupNames().includes(name)) {
      throw new Error("分组不存在");
    }
    this.config.collapsedGroups[name] = !this.config.collapsedGroups[name];
    this.saveConfig();
    return this.getState();
  }

  toggleGroupLock(rawName) {
    const name = validateGroupName(rawName);
    if (!this.getGroupNames().includes(name)) {
      throw new Error("分组不存在");
    }
    this.config.lockedGroups[name] = !this.config.lockedGroups[name];
    this.saveConfig();
    return this.getState();
  }

  saveGroupFileOrder(rawName, rawFileNames) {
    const name = validateGroupName(rawName);
    if (!this.getGroupNames().includes(name)) {
      throw new Error("分组不存在");
    }
    if (this.config.lockedGroups[name]) {
      throw new Error("分组已锁定，无法调整文件顺序");
    }
    if (!Array.isArray(rawFileNames)) {
      throw new Error("文件顺序格式不正确");
    }
    const currentFiles = this.getGroupFiles(name);
    const currentSet = new Set(currentFiles);
    const requested = [];
    for (const rawFileName of rawFileNames) {
      const fileName = String(rawFileName);
      if (
        currentSet.has(fileName) &&
        path.basename(fileName) === fileName &&
        !requested.includes(fileName)
      ) {
        requested.push(fileName);
      }
    }
    this.config.groupFileOrders[name] = [
      ...requested,
      ...currentFiles.filter((fileName) => !requested.includes(fileName))
    ];
    this.saveConfig();
    return this.config.groupFileOrders[name];
  }

  saveGroupView(rawName, rawView) {
    const name = validateGroupName(rawName);
    if (!this.getGroupNames().includes(name)) {
      throw new Error("分组不存在");
    }
    const view = rawView && typeof rawView === "object" ? rawView : {};
    const number = (value, fallback, min, max) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
    };
    const allowedColors = new Set(["blue", "violet", "mint", "amber", "rose", "slate"]);
    const current = this.config.groupViews[name] || {};
    this.config.groupViews[name] = {
      x: number(view.x, current.x || 28, 0, 6000),
      y: number(view.y, current.y || 28, 0, 6000),
      width: number(view.width, current.width || 330, 240, 900),
      height: number(view.height, current.height || 260, 128, 900),
      color: allowedColors.has(view.color) ? view.color : (current.color || "blue"),
      opacity: number(view.opacity, current.opacity ?? 0.86, 0.3, 1)
    };
    this.saveConfig();
    return this.config.groupViews[name];
  }

  renameGroup(rawName, rawNewName) {
    const name = validateGroupName(rawName);
    const newName = validateGroupName(rawNewName);
    if (!this.config.customGroups.includes(name)) {
      throw new Error("系统分类不能改名");
    }
    if (name === newName) {
      return this.getState();
    }
    if (this.getGroupNames().includes(newName)) {
      throw new Error("这个分组已经存在");
    }
    this.config.customGroups = this.config.customGroups.map((item) =>
      item === name ? newName : item
    );
    if (Object.hasOwn(this.config.collapsedGroups, name)) {
      this.config.collapsedGroups[newName] = this.config.collapsedGroups[name];
      delete this.config.collapsedGroups[name];
    }
    if (Object.hasOwn(this.config.groupViews, name)) {
      this.config.groupViews[newName] = this.config.groupViews[name];
      delete this.config.groupViews[name];
    }
    if (Object.hasOwn(this.config.lockedGroups, name)) {
      this.config.lockedGroups[newName] = this.config.lockedGroups[name];
      delete this.config.lockedGroups[name];
    }
    if (Object.hasOwn(this.config.groupDirectories, name)) {
      this.config.groupDirectories[newName] = this.config.groupDirectories[name];
      delete this.config.groupDirectories[name];
    }
    if (Object.hasOwn(this.config.groupFileOrders, name)) {
      this.config.groupFileOrders[newName] = this.config.groupFileOrders[name];
      delete this.config.groupFileOrders[name];
    }
    this.saveConfig();
    return this.getState();
  }

  deleteGroup(rawName) {
    const name = validateGroupName(rawName);
    if (!this.config.customGroups.includes(name)) {
      throw new Error("系统分类不能删除");
    }
    const directory = this.getGroupDirectory(name);
    if (fs.existsSync(directory)) {
      const entries = fs.readdirSync(directory).filter((entry) => !isHidden(entry));
      if (entries.length > 0) {
        throw new Error("文件夹不为空，无法安全删除");
      }
      fs.rmdirSync(directory);
    }
    this.config.customGroups = this.config.customGroups.filter((item) => item !== name);
    delete this.config.collapsedGroups[name];
    delete this.config.groupViews[name];
    delete this.config.lockedGroups[name];
    delete this.config.groupDirectories[name];
    delete this.config.groupFileOrders[name];
    this.saveConfig();
    return this.getState();
  }

  moveFileToDesktop(fileName, rawGroupName) {
    const groupName = validateGroupName(rawGroupName);
    if (this.config.lockedGroups[groupName]) {
      throw new Error("分组已锁定，无法移出文件");
    }
    const source = path.resolve(this.getGroupDirectory(groupName), fileName);
    if (!isDirectChild(this.getGroupDirectory(groupName), source) || !fs.existsSync(source)) {
      throw new Error("文件不存在");
    }
    const destination = uniqueDestination(this.desktopPath, fileName);
    fs.renameSync(source, destination);
    this.config.groupFileOrders[groupName] = this.getGroupFiles(groupName);
    this.saveConfig();
    return { from: fileName, to: path.basename(destination), groupName };
  }

  moveFiles(fileNames, rawGroupName) {
    return this.moveFilesBetween(fileNames, null, rawGroupName);
  }

  moveDesktopPaths(paths, rawGroupName) {
    if (!Array.isArray(paths)) {
      throw new Error("文件列表格式不正确");
    }
    const names = [];
    for (const rawPath of paths) {
      const candidate = path.resolve(String(rawPath));
      if (!isDirectChild(this.desktopPath, candidate) || !fs.existsSync(candidate)) {
        continue;
      }
      const stat = fs.lstatSync(candidate);
      if (
        (stat.isFile() || stat.isDirectory()) &&
        !stat.isSymbolicLink() &&
        !isHidden(path.basename(candidate))
      ) {
        names.push(path.basename(candidate));
      }
    }
    return this.moveFilesBetween(names, null, rawGroupName);
  }

  moveFilesBetween(fileNames, rawSourceGroup, rawGroupName) {
    if (!Array.isArray(fileNames)) {
      throw new Error("文件列表格式不正确");
    }
    const groupName = validateGroupName(rawGroupName);
    if (this.config.lockedGroups[groupName]) {
      throw new Error("分组已锁定，无法拖入或移动文件");
    }
    if (rawSourceGroup && this.config.lockedGroups[validateGroupName(rawSourceGroup)]) {
      throw new Error("分组已锁定，无法移动其中的文件");
    }
    const targetDirectory = this.getGroupDirectory(groupName);
    fs.mkdirSync(targetDirectory, { recursive: true });
    const sourceDirectory = rawSourceGroup
      ? this.getGroupDirectory(validateGroupName(rawSourceGroup))
      : this.desktopPath;
    this.config.groupFileOrders[groupName] = this.getGroupFiles(groupName);
    if (rawSourceGroup) {
      this.config.groupFileOrders[rawSourceGroup] = this.getGroupFiles(rawSourceGroup);
    }

    const uniqueNames = [...new Set(fileNames.map((name) => String(name)))];
    const moved = [];

    for (const fileName of uniqueNames) {
      if (!fileName || isHidden(fileName) || path.basename(fileName) !== fileName) {
        continue;
      }
      const source = path.resolve(sourceDirectory, fileName);
      if (!isDirectChild(sourceDirectory, source) || !fs.existsSync(source)) {
        continue;
      }
      const stat = fs.lstatSync(source);
      if ((!stat.isFile() && !stat.isDirectory()) || stat.isSymbolicLink()) {
        continue;
      }
      const destination = uniqueDestination(targetDirectory, fileName);
      fs.renameSync(source, destination);
      moved.push({
        from: fileName,
        to: path.basename(destination),
        sourceGroup: rawSourceGroup || null,
        groupName
      });
    }
    if (moved.length > 0) {
      this.config.groupFileOrders[groupName] = this.getGroupFiles(groupName);
      if (rawSourceGroup) {
        this.config.groupFileOrders[rawSourceGroup] = this.getGroupFiles(rawSourceGroup);
      }
      this.saveConfig();
    }
    return moved;
  }

}

module.exports = {
  DEFAULT_GROUPS,
  DesktopOrganizer,
  classifyFile,
  defaultConfig,
  isDirectChild,
  safeReadConfig,
  uniqueDestination,
  validateGroupName
};
