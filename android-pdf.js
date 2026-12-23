import { Printer } from "@capgo/capacitor-printer";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import html2pdf from "html2pdf.js";

window.proaryIsNative = Capacitor.isNativePlatform();

window.proaryPrintAndroid = async function (name, html) {
    if (!window.proaryIsNative) {
        throw new Error("Native printing is only available in the Android app.");
    }

    if (typeof Printer?.printHtml !== "function") {
        throw new Error("Printer.printHtml is not available.");
    }

    return await Printer.printHtml({ name, html });
};

async function waitForPdfRender(printRoot) {
    if (document.fonts?.ready) {
        await document.fonts.ready;
    }

    await Promise.all(
        [...printRoot.querySelectorAll("img")].map(image => {
            if (image.complete) {
                return image.decode
                    ? image.decode().catch(() => undefined)
                    : undefined;
            }

            return new Promise(resolve => {
                image.addEventListener("load", resolve, { once: true });
                image.addEventListener("error", resolve, { once: true });
            });
        })
    );

    const nextFrame = () => new Promise(resolve => {
        if (typeof requestAnimationFrame === "function") {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
        } else {
            setTimeout(resolve, 0);
        }
    });

    await nextFrame();

    const bounds = printRoot.getBoundingClientRect();

    if (!bounds.width || !bounds.height || !printRoot.textContent.trim()) {
        throw new Error("The PDF print view did not render content.");
    }
}

// This is the only PDF generation path used by Export PDF and Share PDF.
// Delivery is deliberately kept outside this function so both features always
// receive identical PDF bytes, layout, pagination and image quality.

window.proaryGeneratePdfBlob = async function (printRoot) {
    if (!(printRoot instanceof HTMLElement)) {
        throw new Error("The PDF print view is not available.");
    }

    const pdfRoot = printRoot.cloneNode(true);
    pdfRoot.id = "proaryAndroidPdfRoot";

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
        #proaryAndroidPdfRoot {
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

        #proaryAndroidPdfRoot * {
            visibility: visible !important;
        }

        #proaryAndroidPdfRoot .proary-print-sheet {
            display: block !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            break-after: page !important;
            page-break-after: always !important;
        }

        #proaryAndroidPdfRoot .proary-print-sheet:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
        }

        #proaryAndroidPdfRoot .proary-print-heading {
            margin-bottom: 12px !important;
        }

        #proaryAndroidPdfRoot .proary-print-heading h1 {
            font-size: 19pt !important;
            color: #172033 !important;
            margin: 0 0 5px !important;
        }

        #proaryAndroidPdfRoot .proary-print-heading p {
            font-size: 9pt !important;
            color: #667085 !important;
            margin: 3px 0 !important;
        }

        #proaryAndroidPdfRoot .proary-print-table {
            display: table !important;
            width: 100% !important;
            table-layout: fixed !important;
            border-collapse: collapse !important;
            font-size: 9pt !important;
        }

        #proaryAndroidPdfRoot .proary-print-table thead {
            display: table-header-group !important;
        }

        #proaryAndroidPdfRoot .proary-print-table th,
        #proaryAndroidPdfRoot .proary-print-table td {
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

        #proaryAndroidPdfRoot .proary-print-table th {
            background: #eef2f7 !important;
            font-weight: 700 !important;
        }

        #proaryAndroidPdfRoot .proary-print-cell-content {
            display: block !important;
            width: 100% !important;
            white-space: pre-wrap !important;
            overflow-wrap: anywhere !important;
            word-break: normal !important;
            line-height: 1.4 !important;
            font-size: 9pt !important;
        }

        #proaryAndroidPdfRoot .proary-print-empty {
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
            requestAnimationFrame(() =>
                requestAnimationFrame(resolve)
            );
        });

        await waitForPdfRender(pdfRoot);
        const bounds = pdfRoot.getBoundingClientRect();

        if (!bounds.width || !bounds.height || !pdfRoot.textContent.trim()) {
            throw new Error("PDF content could not be rendered.");
        }

        const blob = await html2pdf()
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

return blob;

    } finally {
        wrapper.remove();
    }
};


async function blobToBase64(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    const chunkSize = 0x8000;

    for (let index = 0; index < bytes.length; index += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }

    return btoa(binary);
}

window.proarySharePdf = async function (filename, blob) {
    if (!window.proaryIsNative) {
        throw new Error("Native PDF sharing is only available in the Android app.");
    }

    const support = await Share.canShare();

    if (!support.value) {
        return false;
    }

    const path = `proary/${filename}`;
    const data = await blobToBase64(blob);

    await Filesystem.writeFile({
        path,
        data,
        directory: Directory.Cache,
        recursive: true
    });

    const file = await Filesystem.getUri({
        path,
        directory: Directory.Cache
    });

    await Share.share({
        title: filename,
        files: [file.uri],
        dialogTitle: "Share PDF"
    });
};
