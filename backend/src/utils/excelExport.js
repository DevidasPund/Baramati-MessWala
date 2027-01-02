let cachedXlsx = null;

const getXlsxModule = async () => {
  if (!cachedXlsx) {
    cachedXlsx = await import('xlsx');
  }
  return cachedXlsx;
};

export const generateExcelBuffer = async (data, sheetName = 'Report') => {
  const XLSX = await getXlsxModule();
  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  return buffer;
};
