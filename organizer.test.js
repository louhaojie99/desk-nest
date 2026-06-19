const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  DesktopOrganizer,
  classifyFile,
  uniqueDestination,
  validateGroupName
} = require("./organizer");

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "desk-nest-"));
  const desktop = path.join(root, "Desktop");
  fs.mkdirSync(desktop);
  return {
    root,
    desktop,
    config: path.join(root, "config.json")
  };
}

test("按扩展名分类，未知类型进入其他", () => {
  assert.equal(classifyFile("照片.HEIC"), "图片");
  assert.equal(classifyFile("说明.md"), "文档");
  assert.equal(classifyFile("脚本.py"), "代码");
  assert.equal(classifyFile("无扩展名"), "其他");
});

test("校验分组名称", () => {
  assert.equal(validateGroupName("  工作资料  "), "工作资料");
  assert.throws(() => validateGroupName("../秘密"), /非法字符/);
  assert.throws(() => validateGroupName(""), /不能为空/);
});

test("同名文件自动生成不覆盖名称", () => {
  const existing = new Set(["/target/a.txt", "/target/a (1).txt"]);
  const result = uniqueDestination("/target", "a.txt", (candidate) => existing.has(candidate));
  assert.equal(result, path.join("/target", "a (2).txt"));
});

test("获取状态时只包含桌面文件并跳过隐藏文件", () => {
  const workspace = makeWorkspace();
  fs.writeFileSync(path.join(workspace.desktop, "报告.pdf"), "a");
  fs.writeFileSync(path.join(workspace.desktop, ".DS_Store"), "hidden");
  fs.mkdirSync(path.join(workspace.desktop, "现有文件夹"));
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);

  const state = organizer.getState();
  assert.deepEqual(state.looseFiles, ["报告.pdf"]);
});

test("移动时保留原文件并防止同名覆盖", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  fs.mkdirSync(path.join(workspace.desktop, "文档"));
  fs.writeFileSync(path.join(workspace.desktop, "文档", "报告.pdf"), "old");
  fs.writeFileSync(path.join(workspace.desktop, "报告.pdf"), "new");

  const moved = organizer.moveFiles(["报告.pdf"], "文档");
  assert.equal(moved[0].to, "报告 (1).pdf");
  assert.equal(fs.readFileSync(path.join(workspace.desktop, "文档", "报告.pdf"), "utf8"), "old");
  assert.equal(fs.readFileSync(path.join(workspace.desktop, "文档", "报告 (1).pdf"), "utf8"), "new");
});

test("自定义分组与折叠状态会写入配置", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("项目 A");
  organizer.toggleGroup("项目 A");

  const reloaded = new DesktopOrganizer(workspace.desktop, workspace.config);
  const group = reloaded.getState().groups.find((item) => item.name === "项目 A");
  assert.equal(group.collapsed, true);
  assert.equal(fs.existsSync(group.directory), true);
});

test("分组位置尺寸和颜色会持久保存", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("进行中");
  organizer.saveGroupView("进行中", {
    x: 120,
    y: 80,
    width: 420,
    height: 310,
    color: "violet"
  });

  const reloaded = new DesktopOrganizer(workspace.desktop, workspace.config);
  const group = reloaded.getState().groups.find((item) => item.name === "进行中");
  assert.deepEqual(group.view, {
    x: 120,
    y: 80,
    width: 420,
    height: 310,
    color: "violet",
    opacity: 0.86
  });
});

test("新建分组可以保存到指定位置", () => {
  const workspace = makeWorkspace();
  const storage = path.join(workspace.root, "Groups");
  fs.mkdirSync(storage);
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);

  organizer.createGroup("异地项目", storage);
  const group = organizer.getState().groups.find((item) => item.name === "异地项目");

  assert.equal(path.dirname(group.directory), storage);
  assert.equal(fs.existsSync(group.directory), true);
});

test("锁定分组后拒绝拖入和移出文件", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("锁定分组");
  fs.writeFileSync(path.join(workspace.desktop, "待办.txt"), "todo");
  organizer.toggleGroupLock("锁定分组");

  assert.throws(
    () => organizer.moveFiles(["待办.txt"], "锁定分组"),
    /已锁定/
  );
  assert.equal(
    organizer.getState().groups.find((item) => item.name === "锁定分组").locked,
    true
  );
});

test("透明度会限制范围并持久保存", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("透明分组");
  organizer.saveGroupView("透明分组", { opacity: 0.55 });

  const reloaded = new DesktopOrganizer(workspace.desktop, workspace.config);
  assert.equal(
    reloaded.getState().groups.find((item) => item.name === "透明分组").view.opacity,
    0.55
  );
  assert.equal(reloaded.saveGroupView("透明分组", { opacity: 0.1 }).opacity, 0.3);
  assert.equal(reloaded.saveGroupView("透明分组", { opacity: 2 }).opacity, 1);
});

test("分组文件顺序可以自定义并持久保存", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("排序分组");
  const directory = organizer.getGroupDirectory("排序分组");
  fs.writeFileSync(path.join(directory, "甲.txt"), "a");
  fs.writeFileSync(path.join(directory, "乙.txt"), "b");
  fs.writeFileSync(path.join(directory, "丙.txt"), "c");

  organizer.saveGroupFileOrder("排序分组", ["丙.txt", "甲.txt", "乙.txt"]);
  const reloaded = new DesktopOrganizer(workspace.desktop, workspace.config);

  assert.deepEqual(
    reloaded.getState().groups.find((item) => item.name === "排序分组").files,
    ["丙.txt", "甲.txt", "乙.txt"]
  );
});

test("新拖入的文件追加到自定义顺序末尾", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("排序分组");
  const directory = organizer.getGroupDirectory("排序分组");
  fs.writeFileSync(path.join(directory, "甲.txt"), "a");
  fs.writeFileSync(path.join(directory, "乙.txt"), "b");
  organizer.saveGroupFileOrder("排序分组", ["乙.txt", "甲.txt"]);
  fs.writeFileSync(path.join(workspace.desktop, "新文件.txt"), "new");

  organizer.moveFiles(["新文件.txt"], "排序分组");

  assert.deepEqual(
    organizer.getState().groups.find((item) => item.name === "排序分组").files,
    ["乙.txt", "甲.txt", "新文件.txt"]
  );
});

test("锁定分组后拒绝调整文件顺序", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("锁定排序");
  const dir = organizer.getGroupDirectory("锁定排序");
  fs.writeFileSync(path.join(dir, "文件.txt"), "a");
  organizer.toggleGroupLock("锁定排序");

  assert.throws(
    () => organizer.saveGroupFileOrder("锁定排序", ["文件.txt"]),
    /已锁定/
  );
});

test("自定义分组可以改名并保留文件与布局", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("旧项目");
  organizer.saveGroupView("旧项目", { x: 40, y: 50, color: "mint" });
  const oldDirectory = organizer.getGroupDirectory("旧项目");
  fs.writeFileSync(path.join(oldDirectory, "需求.md"), "content");

  organizer.renameGroup("旧项目", "新项目");
  const newDirectory = organizer.getGroupDirectory("新项目");
  const group = organizer.getState().groups.find((item) => item.name === "新项目");
  assert.deepEqual(group.files, ["需求.md"]);
  assert.equal(group.view.color, "mint");
  assert.equal(newDirectory, oldDirectory);
  assert.equal(fs.readFileSync(path.join(newDirectory, "需求.md"), "utf8"), "content");
});

test("文件可以在两个分组之间移动", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("收件");
  organizer.createGroup("归档");
  const srcDir = organizer.getGroupDirectory("收件");
  const dstDir = organizer.getGroupDirectory("归档");
  fs.writeFileSync(path.join(srcDir, "记录.txt"), "hello");

  const moved = organizer.moveFilesBetween(["记录.txt"], "收件", "归档");
  assert.equal(moved.length, 1);
  assert.equal(fs.existsSync(path.join(srcDir, "记录.txt")), false);
  assert.equal(fs.readFileSync(path.join(dstDir, "记录.txt"), "utf8"), "hello");
});

test("桌面窗口只接受桌面根目录中的普通文件", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("桌面分组");
  const groupDir = organizer.getGroupDirectory("桌面分组");
  const desktopFile = path.join(workspace.desktop, "待办.txt");
  const outsideFile = path.join(workspace.root, "外部.txt");
  fs.writeFileSync(desktopFile, "todo");
  fs.writeFileSync(outsideFile, "outside");

  const moved = organizer.moveDesktopPaths([desktopFile, outsideFile], "桌面分组");
  assert.equal(moved.length, 1);
  assert.equal(fs.existsSync(path.join(groupDir, "待办.txt")), true);
  assert.equal(fs.existsSync(outsideFile), true);
});

test("桌面文件夹可以整体拖入分组", () => {
  const workspace = makeWorkspace();
  const organizer = new DesktopOrganizer(workspace.desktop, workspace.config);
  organizer.createGroup("项目");
  const groupDir = organizer.getGroupDirectory("项目");
  const folder = path.join(workspace.desktop, "素材");
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "图片.txt"), "asset");

  const moved = organizer.moveDesktopPaths([folder], "项目");
  assert.equal(moved.length, 1);
  assert.equal(
    fs.readFileSync(path.join(groupDir, "素材", "图片.txt"), "utf8"),
    "asset"
  );
  assert.deepEqual(
    organizer.getState().groups.find((group) => group.name === "项目").files,
    ["素材"]
  );
});
