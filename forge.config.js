module.exports = {
  packagerConfig: {
    // 将应用源码打进 app.asar，减少散落文件。
    asar: true,
    appBundleId: "app.desk-nest.desktop-organizer",
    appCategoryType: "public.app-category.utilities",
    executableName: "桌面分组"
  },
  rebuildConfig: {},
  makers: [
    {
      // 生成适合普通用户安装的 macOS 磁盘镜像。
      name: "@electron-forge/maker-dmg",
      config: {
        format: "ULFO"
      }
    },
    {
      // 同时生成 ZIP，方便内部测试和直接解压运行。
      name: "@electron-forge/maker-zip",
      platforms: ["darwin"]
    }
  ]
};
