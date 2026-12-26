'use strict';

// Builds a resume PDF document straight from the same data objects that
// power the main page (author/skills/works/educations JSON), using pdfmake
// (declarative document definition on top of pdfkit).
//
// All resume content is Latin-only, so we rely on PDFKit's built-in
// standard fonts (Helvetica family) instead of embedding TTF files.

var PdfPrinter = require('pdfmake');

var fonts = {
    Helvetica: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique'
    }
};

var ACCENT_COLOR = '#00bcd4';   // cyan accent used across the site (assets/css/main.css)
var TEXT_COLOR = '#333333';
var MUTED_COLOR = '#777777';
var LINE_COLOR = '#e0e0e0';

function sectionTitle(text) {
    return { text: text, style: 'sectionTitle', margin: [0, 14, 0, 8] };
}

function buildHeader(author) {
    var contactLine = [author.phone, author.email, author.address, author.site]
        .filter(Boolean)
        .join('     •     ');

    return [
        { text: author.name, style: 'name' },
        { text: author.headline, style: 'tagline' },
        {
            text: contactLine,
            style: 'contact',
            margin: [0, 6, 0, 0]
        },
        {
            canvas: [{ type: 'line', x1: 0, y1: 10, x2: 515, y2: 10, lineWidth: 1, lineColor: LINE_COLOR }]
        }
    ];
}

// author.myStory comes straight from author.json.file (already resolved by
// index.js, {{years}} replaced with author.experienceYears) - each entry is
// a paragraph, and pdfmake renders embedded "\n" as line breaks within it.
function buildMyStory(myStory) {
    return [sectionTitle('My Story')].concat(
        (myStory || []).map(function (paragraph) {
            return { text: paragraph, style: 'body', margin: [0, 0, 0, 8] };
        })
    );
}

function skillBar(skill) {
    var barWidth = 150;
    var percent = parseInt(skill.level, 10) || 0;
    var filled = Math.max(0, Math.min(barWidth, Math.round((barWidth * percent) / 100)));

    return {
        unbreakable: true,
        margin: [0, 0, 0, 8],
        stack: [
            {
                columns: [
                    { text: skill.name, style: 'skillName', width: '*' },
                    { text: skill.level, style: 'skillLevel', width: 36, alignment: 'right' }
                ]
            },
            {
                margin: [0, 3, 0, 0],
                canvas: [
                    { type: 'rect', x: 0, y: 0, w: barWidth, h: 5, r: 2, color: LINE_COLOR },
                    { type: 'rect', x: 0, y: 0, w: filled, h: 5, r: 2, color: ACCENT_COLOR }
                ]
            }
        ]
    };
}

function buildSkills(skills) {
    var half = Math.ceil(skills.length / 2);
    var left = skills.slice(0, half);
    var right = skills.slice(half);

    return [
        sectionTitle('Skills'),
        {
            columnGap: 24,
            columns: [
                { width: '*', stack: left.map(skillBar) },
                { width: '*', stack: right.map(skillBar) }
            ]
        }
    ];
}

// Grouped tech stack from data/stack.json.file: "Group: item, item, ...".
function buildStack(stack) {
    if (!stack || !stack.length) {
        return [];
    }
    return [sectionTitle('Tech Stack')].concat(stack.map(function (group) {
        return {
            margin: [0, 0, 0, 4],
            text: [
                { text: group.group + ': ', style: 'label' },
                { text: group.items.join(', '), style: 'body' }
            ]
        };
    }));
}

function stackLine(label, value) {
    if (!value) {
        return [];
    }
    return [{
        margin: [0, 3, 0, 0],
        text: [{ text: label + ': ', style: 'label' }, { text: value, style: 'body' }]
    }];
}

function buildWorkProjects(work) {
    var enabledProjects = (work.projects || []).filter(function (project) {
        return project.enable;
    });

    if (!enabledProjects.length) {
        return [];
    }

    return [{ text: 'Projects:', style: 'label', margin: [0, 5, 0, 2] }].concat(
        enabledProjects.map(function (project) {
            return { text: String(project.name).replace(/&amp;/g, '&'), style: 'body' };
        })
    );
}

function buildWorkItem(work) {
    return {
        unbreakable: true,
        margin: [0, 0, 0, 12],
        stack: [
            {
                columns: [
                    { text: work.position, style: 'itemTitle', width: '*' },
                    { text: work.period, style: 'period', width: 140, alignment: 'right' }
                ]
            },
            { text: [work.name, work.type].filter(Boolean).join(', '), style: 'itemSubtitle' },
            { text: work.main_specialization, style: 'body', margin: [0, 4, 0, 0] },
            { text: work.primary_functions, style: 'body' }
        ].concat(stackLine('Stack', work.stack), buildWorkProjects(work))
    };
}

// Keeps a heading on the same page as the first block after it (the blocks
// themselves are unbreakable, so a lone heading could end up at a page bottom).
function keepWithNext(heading, blocks) {
    if (!blocks.length) {
        return [heading];
    }
    return [{ unbreakable: true, stack: [heading, blocks[0]] }].concat(blocks.slice(1));
}

function buildExperience(works) {
    return keepWithNext(sectionTitle('Experience'), works.map(buildWorkItem));
}

function buildEducationItem(education) {
    var position = [education.position0, education.position1].filter(Boolean).join(' — ');
    var desc = [education.desc0, education.desc1].filter(Boolean).join(' ');

    return {
        unbreakable: true,
        margin: [0, 0, 0, 10],
        stack: [
            {
                columns: [
                    { text: position, style: 'itemTitle', width: '*' },
                    { text: education.period, style: 'period', width: 140, alignment: 'right' }
                ]
            },
            { text: education.name, style: 'itemSubtitle' },
            { text: desc, style: 'body', margin: [0, 4, 0, 0] }
        ]
    };
}

function buildEducation(educations) {
    return keepWithNext(sectionTitle('Education'), educations.map(buildEducationItem));
}

function pad(number) {
    return number < 10 ? '0' + number : '' + number;
}

function formatGeneratedAt(date) {
    return date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate()) +
        ' ' + pad(date.getUTCHours()) + ':' + pad(date.getUTCMinutes()) + ' UTC';
}

// Filesystem/HTTP-header-safe timestamp (no spaces or colons) for use in
// the downloaded file name - see index.js.
function formatFilenameTimestamp(date) {
    return date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate()) +
        '_' + pad(date.getUTCHours()) + pad(date.getUTCMinutes()) + 'UTC';
}

function buildGeneratedAt(date) {
    return {
        text: 'Generated on ' + formatGeneratedAt(date),
        style: 'generatedAt',
        alignment: 'right',
        margin: [0, 20, 0, 0]
    };
}

function getDocDefinition(data) {
    var author = data.author;
    var generatedAt = data.generatedAt || new Date();

    return {
        info: {
            title: author.name + ' - Resume',
            author: author.name,
            subject: 'Generated on ' + formatGeneratedAt(generatedAt)
        },
        pageSize: 'A4',
        pageMargins: [40, 40, 40, 50],
        defaultStyle: {
            font: 'Helvetica',
            fontSize: 10,
            color: TEXT_COLOR
        },
        content: [].concat(
            buildHeader(author),
            buildMyStory(author.myStory),
            buildSkills(data.skills),
            buildStack(data.stack),
            buildExperience(data.works),
            buildEducation(data.educations),
            [buildGeneratedAt(generatedAt)]
        ),
        styles: {
            name: { fontSize: 22, bold: true, color: TEXT_COLOR },
            tagline: { fontSize: 12, color: ACCENT_COLOR, margin: [0, 2, 0, 0] },
            contact: { fontSize: 9, color: MUTED_COLOR },
            sectionTitle: { fontSize: 14, bold: true, color: ACCENT_COLOR },
            label: { fontSize: 9, bold: true, color: MUTED_COLOR },
            body: { fontSize: 9.5, color: TEXT_COLOR, lineHeight: 1.2 },
            skillName: { fontSize: 9.5 },
            skillLevel: { fontSize: 9, color: MUTED_COLOR },
            itemTitle: { fontSize: 11, bold: true },
            itemSubtitle: { fontSize: 9.5, italics: true, color: MUTED_COLOR, margin: [0, 1, 0, 0] },
            period: { fontSize: 9, color: MUTED_COLOR },
            generatedAt: { fontSize: 8, italics: true, color: MUTED_COLOR }
        },
        footer: function (currentPage, pageCount) {
            return {
                margin: [40, 10, 40, 0],
                columns: [
                    { text: author.site, style: 'contact' },
                    { text: currentPage + ' / ' + pageCount, style: 'contact', alignment: 'right' }
                ]
            };
        }
    };
}

function renderPdfBuffer(docDefinition) {
    return new Promise(function (resolve, reject) {
        try {
            var printer = new PdfPrinter(fonts);
            var doc = printer.createPdfKitDocument(docDefinition);
            var chunks = [];

            doc.on('data', function (chunk) {
                chunks.push(chunk);
            });
            doc.on('end', function () {
                resolve(Buffer.concat(chunks));
            });
            doc.on('error', reject);

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

function generateResumePdfBuffer(data) {
    return renderPdfBuffer(getDocDefinition(data));
}

module.exports = {
    generateResumePdfBuffer: generateResumePdfBuffer,
    // Building blocks reused by scripts/build-docs.js for the static
    // CV / About Projects PDFs in public/docs.
    getDocDefinition: getDocDefinition,
    renderPdfBuffer: renderPdfBuffer,
    sectionTitle: sectionTitle,
    buildHeader: buildHeader,
    buildMyStory: buildMyStory,
    buildStack: buildStack,
    stackLine: stackLine,
    keepWithNext: keepWithNext,
    buildEducation: buildEducation,
    colors: { accent: ACCENT_COLOR, text: TEXT_COLOR, muted: MUTED_COLOR, line: LINE_COLOR },
    formatFilenameTimestamp: formatFilenameTimestamp
};
