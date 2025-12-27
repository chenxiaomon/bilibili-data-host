# 数据托管使用指南 (Data Hosting Guide)

本指南介绍如何利用 GitHub 免费托管您的爬虫数据 (`dist/data.json` 和 `dist/images/`)，并在 Next.js 网站中使用。

## 1. 上传到 GitHub

由于您已经初始化了本地 Git 仓库，请按照以下步骤将其推送到 GitHub：

1.  登录 [GitHub](https://github.com/) 并创建一个新的仓库 (Repository)。
    *   **Repository name**: 建议填写 `bilibili-data-host` (或其他您喜欢的名字)。
    *   **Public/Private**: 选择 **Public** (公开)，这样可以直接通过 CDN 访问图片和 JSON。
    *   **不要** 勾选 "Initialize this repository with..." 下的任何选项。

2.  在创建完成后的页面中，找到 "...or push an existing repository from the command line" 这一栏，复制类似下面的命令并在您的终端运行：

    ```bash
    git remote add origin https://github.com/YOUR_USERNAME/bilibili-data-host.git
    git branch -M main
    git push -u origin main
    ```
    *(请将 `YOUR_USERNAME` 替换为您的 GitHub 用户名)*

## 2. 在 Next.js 中使用数据

数据上传后，您可以通过以下两种方式在 Next.js 项目中获取数据：

### 方式 A: GitHub Pages (推荐，更稳定)
您可以去 GitHub 仓库的 **Settings** -> **Pages**，将 source 设置为 `main` branch，保存。
部署完成后，您的数据访问地址为：
- JSON: `https://YOUR_USERNAME.github.io/bilibili-data-host/dist/data.json`
- 图片: `https://YOUR_USERNAME.github.io/bilibili-data-host/dist/images/文件名.jpg`

### 方式 B: jsDelivr CDN (简单，无需配置)
直接使用 jsDelivr 的 CDN 服务（无需任何配置，推送代码即生效）：
- JSON: `https://cdn.jsdelivr.net/gh/YOUR_USERNAME/bilibili-data-host@main/dist/data.json`
- 图片: `https://cdn.jsdelivr.net/gh/YOUR_USERNAME/bilibili-data-host@main/dist/images/文件名.jpg`

### Next.js 代码示例

假设您使用 **方式 B (jsDelivr)**，在 Next.js (`app/page.js` 或组件) 中可以这样写：

```javascript
import Image from "next/image";

// 替换为您的 GitHub 用户名和仓库名
const REPO_URL = "https://cdn.jsdelivr.net/gh/YOUR_USERNAME/bilibili-data-host@main";

async function getData() {
  const res = await fetch(`${REPO_URL}/dist/data.json`);
  if (!res.ok) {
    throw new Error('Failed to fetch data');
  }
  return res.json();
}

export default async function Page() {
  const data = await getData();

  return (
    <main>
      <h1>Bilibili Data</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px' }}>
        {data.map((item, index) => (
          <div key={index} style={{ border: '1px solid #ccc', padding: '10px' }}>
            {/* 注意：需要配置 next.config.js 允许 cdn.jsdelivr.net 域名图片 */}
            <img 
              src={`${REPO_URL}/dist/images/${item.cover}`} 
              alt={item.title} 
              style={{ width: '100%', height: 'auto' }} 
            />
            <h3>{item.title}</h3>
            <p>UP主: {item.uploader}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
```

> **注意**: 在 Next.js 中使用外部图片 (`Next/Image` 或 `img` 标签)，如果使用 `Next/Image`，需要在 `next.config.js` 中添加 `images.domains` 配置。

```javascript
// next.config.js
module.exports = {
  images: {
    domains: ['cdn.jsdelivr.net', 'raw.githubusercontent.com'],
  },
}
```
