import * as XLSX from "xlsx";

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

/**
 * تصدير البيانات إلى ملف Excel
 */
export function exportToExcel(
  data: Record<string, unknown>[],
  columns: ExportColumn[],
  filename: string,
  sheetName = "البيانات"
) {
  // تحضير البيانات
  const headers = columns.map((col) => col.header);
  const rows = data.map((row) =>
    columns.map((col) => {
      const val = row[col.key];
      if (val === null || val === undefined) return "";
      if (val instanceof Date) {
        return val.toLocaleDateString("ar-SA");
      }
      return val;
    })
  );

  // إنشاء worksheet
  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // تعيين عرض الأعمدة
  ws["!cols"] = columns.map((col) => ({ wch: col.width || 20 }));

  // إنشاء workbook
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  // تحميل الملف
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/**
 * تصدير البيانات إلى CSV
 */
export function exportToCSV(
  data: Record<string, unknown>[],
  columns: ExportColumn[],
  filename: string
) {
  const headers = columns.map((col) => col.header).join(",");
  const rows = data.map((row) =>
    columns
      .map((col) => {
        const val = row[col.key];
        if (val === null || val === undefined) return "";
        const str = String(val).replace(/"/g, '""');
        return str.includes(",") ? `"${str}"` : str;
      })
      .join(",")
  );

  const csv = [headers, ...rows].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * تصدير جدول HTML إلى PDF باستخدام print dialog
 */
export function printReport(
  title: string,
  tableHtml: string,
  subtitle?: string
) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;

  printWindow.document.write(`
    <!DOCTYPE html>
    <html dir="rtl" lang="ar">
    <head>
      <meta charset="UTF-8">
      <title>${title}</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap');
        
        * { margin: 0; padding: 0; box-sizing: border-box; }
        
        body {
          font-family: 'Cairo', 'Arial', sans-serif;
          font-size: 12px;
          color: #1a1a1a;
          background: white;
          padding: 20px;
          direction: rtl;
        }
        
        .header {
          text-align: center;
          margin-bottom: 20px;
          border-bottom: 2px solid #1e40af;
          padding-bottom: 15px;
        }
        
        .header h1 {
          font-size: 20px;
          font-weight: 700;
          color: #1e40af;
          margin-bottom: 5px;
        }
        
        .header .subtitle {
          font-size: 13px;
          color: #6b7280;
        }
        
        .header .date {
          font-size: 11px;
          color: #9ca3af;
          margin-top: 5px;
        }
        
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 15px;
        }
        
        th {
          background-color: #1e40af;
          color: white;
          padding: 8px 10px;
          text-align: right;
          font-weight: 600;
          font-size: 11px;
        }
        
        td {
          padding: 7px 10px;
          border-bottom: 1px solid #e5e7eb;
          font-size: 11px;
        }
        
        tr:nth-child(even) td {
          background-color: #f9fafb;
        }
        
        .total-row td {
          background-color: #eff6ff !important;
          font-weight: 700;
          border-top: 2px solid #1e40af;
        }
        
        .footer {
          margin-top: 20px;
          text-align: center;
          font-size: 10px;
          color: #9ca3af;
          border-top: 1px solid #e5e7eb;
          padding-top: 10px;
        }
        
        @media print {
          body { padding: 10px; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${title}</h1>
        ${subtitle ? `<div class="subtitle">${subtitle}</div>` : ""}
        <div class="date">تاريخ الطباعة: ${new Date().toLocaleDateString("ar-SA", {
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}</div>
      </div>
      ${tableHtml}
      <div class="footer">
        نظام ERP المحاسبي المتكامل - جميع الحقوق محفوظة
      </div>
    </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 500);
}

/**
 * تحويل مصفوفة البيانات إلى HTML table
 */
export function buildTableHtml(
  data: Record<string, unknown>[],
  columns: ExportColumn[],
  totals?: Record<string, unknown>
): string {
  const headers = columns.map((col) => `<th>${col.header}</th>`).join("");
  const rows = data
    .map((row) => {
      const cells = columns
        .map((col) => {
          const val = row[col.key];
          if (val === null || val === undefined) return "<td>—</td>";
          if (val instanceof Date) {
            return `<td>${val.toLocaleDateString("ar-SA")}</td>`;
          }
          return `<td>${val}</td>`;
        })
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  let totalRow = "";
  if (totals) {
    const cells = columns
      .map((col) => {
        const val = totals[col.key];
        return `<td>${val !== undefined ? val : ""}</td>`;
      })
      .join("");
    totalRow = `<tr class="total-row">${cells}</tr>`;
  }

  return `
    <table>
      <thead><tr>${headers}</tr></thead>
      <tbody>${rows}${totalRow}</tbody>
    </table>
  `;
}
