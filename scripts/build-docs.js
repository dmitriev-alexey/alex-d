'use strict';

// Builds the static PDFs linked from the site menu, from the same data/
// content as the page and /resume.pdf, so they no longer go stale:
//
//   public/docs/DmitrievAlexeyCV.pdf            - CV (summary, stack, experience)
//   public/docs/DmitrievAlexeyAboutProjects.pdf - every project with period and tech
//
// Run after editing data/:   npm run build:docs
// (file names come from author.pdf_cv / author.pdf in data/author.json.file)

var fs = require('fs');
var path = require('path');

var resumePdf = require('../lib/resumePdf');
var data = require('../lib/data').load();

var author = data.author;
var colors = resumePdf.colors;
var docsRoot = path.join(__dirname, '..', 'public');

var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
var now = new Date();
var updatedLabel = 'Updated ' + MONTHS[now.getUTCMonth()] + ' ' + now.getUTCFullYear();

function decodeEntities(text) {
    return String(text || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
}

function updatedLine() {
    return { text: updatedLabel, style: 'generatedAt', alignment: 'right', margin: [0, 20, 0, 0] };
}

// ---- CV: same layout as /resume.pdf, but a dated document instead of a
// per-request timestamp.
function cvDefinition() {
    var def = resumePdf.getDocDefinition({
        author: author,
        skills: data.skills,
        stack: data.stack,
        works: data.works,
        educations: data.educations
    });
    def.info.title = author.name + ' - CV';
    def.info.subject = updatedLabel;
    def.content.pop();              // drop the "Generated on ..." line
    def.content.push(updatedLine());
    return def;
}

// ---- About Projects: summary + stack, then every enabled project grouped
// by employer, with period, description, tech and store link.
function projectItem(project) {
    var link = project.demo_link && /^https?:\/\//.test(project.demo_link) ? project.demo_link : null;

    return {
        unbreakable: true,
        margin: [0, 0, 0, 9],
        stack: [
            {
                columns: [
                    { text: decodeEntities(project.title), style: 'projectTitle', width: '*' },
                    { text: project.period || '', style: 'period', width: 110, alignment: 'right' }
                ]
            },
            { text: decodeEntities(project.content), style: 'body', margin: [0, 2, 0, 0] }
        ].concat(
            resumePdf.stackLine('Tech', project.tech),
            link ? [{ text: link, link: link, style: 'link', margin: [0, 2, 0, 0] }] : []
        )
    };
}

function companyBlock(work) {
    var projects = (work.projects || []).filter(function (p) { return p.enable && p.title; });
    if (!projects.length) {
        return [];
    }

    return resumePdf.keepWithNext({
        margin: [0, 6, 0, 4],
        stack: [
            {
                columns: [
                    { text: work.name, style: 'companyTitle', width: '*' },
                    { text: work.period, style: 'period', width: 140, alignment: 'right' }
                ]
            },
            { text: work.position, style: 'itemSubtitle' }
        ].concat(resumePdf.stackLine('Stack', work.stack), [{
            canvas: [{ type: 'line', x1: 0, y1: 6, x2: 515, y2: 6, lineWidth: 0.5, lineColor: colors.line }],
            margin: [0, 0, 0, 8]
        }])
    }, projects.map(projectItem));
}

function projectsDefinition() {
    var base = cvDefinition();   // reuse page setup, styles and footer

    base.info.title = author.name + ' - About Projects';
    base.content = [].concat(
        resumePdf.buildHeader(author),
        resumePdf.buildMyStory(author.myStory),
        resumePdf.buildStack(data.stack),
        resumePdf.keepWithNext(resumePdf.sectionTitle('Projects'),
            data.works.reduce(function (all, work) { return all.concat(companyBlock(work)); }, [])),
        [updatedLine()]
    );
    base.styles.companyTitle = { fontSize: 12.5, bold: true, color: colors.text };
    base.styles.projectTitle = { fontSize: 10.5, bold: true };
    base.styles.link = { fontSize: 8.5, color: colors.accent };
    return base;
}

function write(relPath, def) {
    var target = path.join(docsRoot, relPath);
    return resumePdf.renderPdfBuffer(def).then(function (buffer) {
        fs.writeFileSync(target, buffer);
        console.log('wrote ' + path.relative(process.cwd(), target) + ' (' + Math.round(buffer.length / 1024) + ' KB)');
    });
}

write(author.pdf_cv, cvDefinition())
    .then(function () { return write(author.pdf, projectsDefinition()); })
    .catch(function (err) {
        console.error(err);
        process.exit(1);
    });
