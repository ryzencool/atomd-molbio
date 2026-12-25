# MolBio

[English](README.md)

atomd 里的分子生物学工作台，移植自 [obsidian-molbio](https://github.com/jvogan/obsidian-molbio)（MIT）。质粒、序列和实验记录都是库里的普通 Markdown。

需要 atomd 1.12 或更高版本，支持 macOS、Windows 和 Linux。图谱、序列、比对、测序图、板和结构由运行在 atomd 引擎里的部分绘制，桌面版启动时才加载，所以**安装后请重启一次 atomd**。工作台、资料库、命令和供 AI 调用的十二个工具在手机上也能用。

## 质粒和序列

- `plasmid` 块画出可交互的环形或线形图谱：指向特征显示名称，点按选中，拖动旋转环形图谱。
- `sequence` 块显示质粒的碱基、互补链、阅读框（`translation: +1` … `6frame`）、特征、ORF（`orfs: true`）和 GC（`gc: true`）。`plasmid:` 指定质粒名，`source:` 指定所在笔记（`.` 是当前笔记），`range: 396..454` 只显示一段。块里只写碱基也可以。拖动选中碱基，会显示长度、GC、Tm 和翻译结果。
- 内置 207 种限制酶。`restriction: MCS`（常用克隆酶）、`restriction: all` 或一串酶名，会在 `sequence` 块上标出切点；`plasmid` 图谱用 `enzymes:`，并列出每种酶的切割位置。

````markdown
```plasmid
name: my-plasmid
length: 4000
topology: circular
features:
  - { name: GFP, start: 100, end: 820, strand: 1, type: CDS }
  - { name: AmpR, start: 1500, end: 2360, strand: -1, type: CDS }
  - { name: ori, start: 3000, end: 3600, strand: 1, type: rep_origin }
```
````

- **自动标注**：用 69 个常见元件（启动子、抗性基因、复制起点、标签、引物）比对质粒的碱基，把找到的写进块里。只认完全一致的，正反链都查，不会重复写。

## 工作台

- **酶切**：用选中的酶切割，显示片段，以及与 1 kb ladder 并排的电泳图。选中的酶也会标在图谱和序列上。
- **引物**：为选中的特征（或整个质粒）设计引物对，给出最近邻法 Tm、GC、3′ 端 GC 夹、发夹、二聚体和产物大小，可以写成笔记里的表格。
- **克隆**：黏性末端**连接**（用酶切页选中的酶，插入片段两个方向都算）、Type IIS 酶的 **Golden Gate**、附带同源引物的 **Gibson**、按 att 核心序列的 **Gateway** LR/BP。结果可以存成新的质粒笔记。
- **密码子**：按大肠杆菌、酵母、人、小鼠或果蝇的偏好改写编码序列，蛋白不变，同时去掉酶切页选中的酶切位点，打断过长的单碱基重复，还可以把 GC 调向一半。改写前后的 CAI 和 GC 都会列出。
- **CRISPR**：查找 SpCas9（NGG 或 NAG）、SaCas9、Cas12a 能切的向导并打分（适用时用 CRISPRater），列出 GC、连续重复、发夹，以及 seed 在同一分子别处出现的次数。最好的十条可以写进笔记。

## 比对、测序和结构

- `alignment` 块对齐多条序列：库里的质粒、写在块里的碱基，或直接粘贴的 FASTA，在共有序列下标出不一致的列。
- `trace` 块画出库里 `.ab1` 文件的 Sanger 测序图，质量差的位置加底色。指定质粒后会与它比对，标出不同的碱基。**导入测序文件**命令会为它新建一篇笔记。
- `structure` 块画出库里 PDB 文件的蛋白骨架：螺旋、折叠和无规卷曲，按深浅表示前后，拖动旋转，双击回到正面。它是平面投影，不是真正的 3D。

````markdown
```structure
file: Structures/1ABC.pdb
color: fold
height: 360
```
````

## 板和冻存盒

`plate` 块画出孔板、管架或冻存盒，6 到 384 孔，或 9 × 9 这样的方盒。指向一个孔查看内容，点按保持显示；写了 `link:` 的孔可以打开对应的笔记。

````markdown
```plate
name: Freezer box 3
format: 96
wells:
  A1: pUC19 clone 1
  A2:
    label: pET28a-GFP
    note: glycerol stock
    colour: green
    link: "[[Plasmids/pET28a]]"
```
````

## 资料库和实验记录

- **资料库**（功能区的第二个按钮）汇总库里的质粒、笔记表格中的引物、测序图、盒子和实验记录。左侧按所在文件夹分成项目，可以一起搜索。
- **实验记录**每天一篇，放在 `Notebook/` 下。MolBio 做的每件事都会记一行：导入、标注、设计引物、构建分子、读取测序图。你也可以在资料库里自己写一行。
- **用模板新建笔记**使用 `Templates/` 下你自己的模板，或 MolBio 自带的四个：质粒、克隆实验、测序、冻存盒。`{{name}}`、`{{date}}`、`{{time}}` 会自动填好。

## 导入和导出

- 导入 GenBank、FASTA 或 SnapGene `.dna` 文件，也可以直接粘贴这些格式或纯碱基。
- **从 NCBI 获取**：输入登录号，把 GenBank 记录写成质粒笔记。**从 Addgene 获取**：粘贴 Addgene 的 Sequences 页里的链接（Addgene 没有免费接口）。
- **在 NCBI 上 BLAST**：会先说明质粒的碱基将发送到 NCBI，再把命中结果写成笔记里的表格。
- 导出 GenBank、FASTA，图谱导出为 SVG，特征、引物、酶切片段、切点和向导导出为 CSV。文件放在笔记旁边。

## 实验室自己的酶、元件和颜色

写在普通的表格里，MolBio 启动时读取，修改后自动更新：

- `Enzymes.md`：酶，例如 `| LabI | G^GATC_C |`，Type IIS 酶写成 `GGTCTC(1/5)`。
- `Features.md`：名称、类型和碱基，自动标注时也会查找它们。
- `Colours.md`：特征类型和颜色。

## 给 AI 用的工具

atomd 的 AI 可以调用十二个 MolBio 工具：列出库里的质粒、查看特征、酶切、查切点（`unique: true` 只看单切点酶）、翻译和 ORF、引物 Tm、引物设计、CRISPR 向导、密码子优化、比对两条序列或定位一条读段、查询酶的信息、标注质粒。标注质粒会在写入前先问你。
