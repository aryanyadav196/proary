
import html2pdf from "html2pdf.js";

window.proaryGenerateWebsitePdfBlob = async function (printRoot) {
    if (!(printRoot instanceof HTMLElement)) {
        throw new Error("PDF print view is not available.");
    }

    const pdfRoot = printRoot.cloneNode(true);
    pdfRoot.id = "proaryWebsitePdfRoot";

    const wrapper = document.createElement("div");

    wrapper.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 1120px;
        background: #ffffff;
        z-index: 2147483647;
        visibility: visible;
        pointer-events: none;
    `;

    const pdfStyle = document.createElement("style");

    pdfStyle.textContent = `
        #proaryWebsitePdfRoot {
            display: block !important;
            position: relative !important;
            width: 1120px !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #172033 !important;
            font-family: Arial, sans-serif !important;
            visibility: visible !important;
        }

        #proaryWebsitePdfRoot * {
            visibility: visible !important;
        }

        #proaryWebsitePdfRoot .proary-print-sheet {
            display: block !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            break-after: page !important;
            page-break-after: always !important;
        }

        #proaryWebsitePdfRoot .proary-print-sheet:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
        }

        #proaryWebsitePdfRoot .proary-print-heading {
            margin-bottom: 12px !important;
        }

        #proaryWebsitePdfRoot .proary-print-heading h1 {
            font-size: 19pt !important;
            color: #172033 !important;
            margin: 0 0 5px !important;
        }

        #proaryWebsitePdfRoot .proary-print-heading p {
            font-size: 9pt !important;
            color: #667085 !important;
            margin: 3px 0 !important;
        }

        #proaryWebsitePdfRoot .proary-print-table {
            display: table !important;
            width: 100% !important;
            table-layout: fixed !important;
            border-collapse: collapse !important;
            font-size: 9pt !important;
        }

        #proaryWebsitePdfRoot .proary-print-table thead {
            display: table-header-group !important;
        }

        #proaryWebsitePdfRoot .proary-print-table th,
        #proaryWebsitePdfRoot .proary-print-table td {
            border: 1px solid #cbd3df !important;
            padding: 7px !important;
            text-align: left !important;
            vertical-align: top !important;
            white-space: normal !important;
            overflow: visible !important;
            overflow-wrap: anywhere !important;
            word-break: normal !important;
            color: #172033 !important;
            background: #ffffff !important;
        }

        #proaryWebsitePdfRoot .proary-print-table th {
            background: #eef2f7 !important;
            font-weight: 700 !important;
        }

        #proaryWebsitePdfRoot .proary-print-cell-content {
            display: block !important;
            width: 100% !important;
            white-space: pre-wrap !important;
            overflow-wrap: anywhere !important;
            word-break: normal !important;
            line-height: 1.4 !important;
            font-size: 9pt !important;
        }

        #proaryWebsitePdfRoot .proary-print-empty {
            text-align: center !important;
            padding: 18px !important;
        }
    `;

    wrapper.appendChild(pdfStyle);
    wrapper.appendChild(pdfRoot);
    document.body.appendChild(wrapper);

    try {
        if (document.fonts?.ready) {
            await document.fonts.ready;
        }

        await new Promise(resolve => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
        });

        const bounds = pdfRoot.getBoundingClientRect();

        if (!bounds.width || !bounds.height || !pdfRoot.textContent.trim()) {
            throw new Error("PDF content could not be rendered.");
        }

        return await html2pdf()
            .set({
                margin: [10, 10, 10, 10],
                image: {
                    type: "jpeg",
                    quality: 0.98
                },
                html2canvas: {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: "#ffffff",
                    logging: false
                },
                pagebreak: {
                    mode: ["css", "legacy"]
                },
                jsPDF: {
                    unit: "mm",
                    format: "a4",
                    orientation: "landscape"
                }
            })
            .from(pdfRoot)
            .outputPdf("blob");

    } finally {
        wrapper.remove();
    }
};
