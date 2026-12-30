const DOMAIN_PART = "gifposter" + ".com";
const MAIN_URL = "https://" + "bing." + DOMAIN_PART + "/";
const TARGET_FILENAME = "BingWallpaper/bing_wallpaper_of_the_day.jpg";

function cleanHtml(str) {
  if (!str) return "";
  return str
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function getCurrentYM() {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function saveAndShowInFiles(item) {
  return new Promise((resolve, reject) => {
    chrome.downloads.search({ query: ["bing_wallpaper_of_the_day.jpg"] }, (results) => {
      if (results && results.length > 0) {
        results.forEach((entry) => chrome.downloads.erase({ id: entry.id }));
      }

      chrome.downloads.download(
        {
          url: item.imageUrl,
          filename: TARGET_FILENAME,
          conflictAction: "overwrite",
          saveAs: false
        },
        (downloadId) => {
          if (chrome.runtime.lastError || !downloadId) {
            reject(new Error(chrome.runtime.lastError?.message || "Download failed"));
            return;
          }

          const onChanged = (delta) => {
            if (delta.id === downloadId && delta.state) {
              if (delta.state.current === "complete") {
                chrome.downloads.onChanged.removeListener(onChanged);
                chrome.downloads.show(downloadId);
                resolve(downloadId);
              } else if (delta.state.current === "interrupted") {
                chrome.downloads.onChanged.removeListener(onChanged);
                reject(new Error("Download interrupted"));
              }
            }
          };

          chrome.downloads.onChanged.addListener(onChanged);
        }
      );
    });
  });
}

async function fetchWallpapersForMonth(ym) {
  const targetYm = ym || getCurrentYM();
  const isCurrentMonth = targetYm === getCurrentYM();
  const items = [];
  const imgRegex = new RegExp("https://[^\"'\\s]+\\." + DOMAIN_PART.replace(".", "\\.") + "/bingImages/[^\"'\\s]+\\.jpg(?:_mb|_sm)?", "i");
  const globalImgRegex = new RegExp("https://[^\"'\\s]+\\." + DOMAIN_PART.replace(".", "\\.") + "/bingImages/[^\"'\\s]+\\.jpg(?:_mb|_sm)?", "gi");

  if (isCurrentMonth) {
    try {
      const mainRes = await fetch(MAIN_URL);
      if (mainRes.ok) {
        const mainHtml = await mainRes.text();
        const imgMatch = mainHtml.match(imgRegex);

        if (imgMatch) {
          const cleanUrl = imgMatch[0].replace(/_(mb|sm)$/i, "");
          let title = "Bing Image of the Day";
          let copyright = "";
          let description = "";

          const sectionMatch = mainHtml.match(/Bing Image Of The Day[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2|<div class=")/i);
          if (sectionMatch) {
            title = cleanHtml(sectionMatch[1]);
            const rest = sectionMatch[2];
            const copyMatch = rest.match(/<h5[^>]*>([\s\S]*?)<\/h5>/i);
            if (copyMatch) copyright = cleanHtml(copyMatch[1]);

            const pMatch = rest.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
            if (pMatch) {
              description = cleanHtml(pMatch[1]);
            } else {
              const textBlock = rest.split(/<\/h5>/i).pop().split(/<img/i)[0];
              description = cleanHtml(textBlock);
            }
          }

          items.push({
            date: "Today",
            title,
            copyright,
            description,
            imageUrl: cleanUrl
          });
        }
      }
    } catch (e) {
      console.warn("Main page fetch failed:", e);
    }
  }

  const archiveUrl = MAIN_URL + "archive/" + targetYm + ".html";
  const archRes = await fetch(archiveUrl);
  if (!archRes.ok) {
    if (items.length === 0) {
      throw new Error(`Archive for ${targetYm.slice(0, 4)}-${targetYm.slice(4)} not found`);
    }
  } else {
    const archHtml = await archRes.text();
    const blocks = archHtml.split(/<h3[^>]*>/i).slice(1);
    const archiveItems = [];

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const h3End = block.indexOf("</h3>");
      if (h3End === -1) continue;

      const headerText = cleanHtml(block.slice(0, h3End));
      if (/^\d{4}$/.test(headerText)) continue;

      const dateMatch = headerText.match(/^(\d{4}-\d{2}-\d{2})\s*(.*)$/);
      const dateStr = dateMatch ? dateMatch[1] : "";
      const titleStr = dateMatch ? dateMatch[2] : headerText;

      const afterH3 = block.slice(h3End + 5).split(/<\/li>|<div class="monthly"/i)[0];
      const descStr = cleanHtml(afterH3);

      const prevChunk = i === 0 ? archHtml.split(/<h3[^>]*>/i)[0] : blocks[i - 1];
      const prevImgs = prevChunk.match(globalImgRegex);

      if (prevImgs && prevImgs.length > 0) {
        const cleanUrl = prevImgs[prevImgs.length - 1].replace(/_(mb|sm)$/i, "");
        if (!items.some((item) => item.imageUrl === cleanUrl)) {
          archiveItems.push({
            date: dateStr,
            title: titleStr,
            copyright: "",
            description: descStr,
            imageUrl: cleanUrl
          });
        }
      }
    }

    archiveItems.reverse();
    items.push(...archiveItems);
  }

  if (items.length === 0) {
    throw new Error("No wallpapers found for this period.");
  }

  await chrome.storage.local.set({
    wallpapers: items,
    currentIndex: 0,
    selectedYm: targetYm
  });

  return items;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "syncList") {
    fetchWallpapersForMonth(request.ym)
      .then((items) => sendResponse({ success: true, items }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (request.action === "saveAndOpen") {
    saveAndShowInFiles(request.item)
      .then(() => sendResponse({ success: true }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  fetchWallpapersForMonth(getCurrentYM()).catch(console.error);
  chrome.alarms.create("dailyBingSync", { periodInMinutes: 720 });
});

chrome.runtime.onStartup.addListener(() => {
  fetchWallpapersForMonth(getCurrentYM()).catch(console.error);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "dailyBingSync") {
    fetchWallpapersForMonth(getCurrentYM()).catch(console.error);
  }
});
