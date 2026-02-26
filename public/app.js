// ═══════════════════════════════════════════════════
// TGmoji v2 — Frontend (Client-Side Processing)
// All conversion runs in the browser — no server needed
// ═══════════════════════════════════════════════════

(function () {
    'use strict';

    // ── Preset Configurations ──
    const PRESETS = {
        'telegram-emoji': {
            width: 100, height: 100, fps: 30, duration: 3,
            gif: false, webm: true, sticker: false
        },
        'telegram-sticker': {
            width: 512, height: 512, fps: 30, duration: 3,
            gif: false, webm: false, sticker: true
        },
        'discord-emoji': {
            width: 128, height: 128, fps: 20, duration: 2,
            gif: true, webm: false, sticker: false
        },
        'hq-gif': {
            width: 512, height: 512, fps: 30, duration: 2,
            gif: true, webm: false, sticker: false
        },
        'all-formats': {
            width: null, height: null, fps: 30, duration: 2,
            gif: true, webm: true, sticker: true
        }
        // 'custom' has no config — user controls everything
    };

    let activePreset = 'all-formats';

    function applyPreset(name) {
        activePreset = name;

        // Update active pill style
        document.querySelectorAll('.preset-pill').forEach(pill => {
            pill.classList.toggle('active', pill.dataset.preset === name);
        });

        if (name === 'custom' || !PRESETS[name]) return;

        const p = PRESETS[name];

        // Dimensions (null = keep current / auto-detected)
        if (p.width !== null) {
            document.getElementById('gifWidth').value = p.width;
        }
        if (p.height !== null) {
            document.getElementById('gifHeight').value = p.height;
        }

        // Animation settings
        document.getElementById('fps').value = p.fps;
        document.getElementById('duration').value = p.duration;

        // Output toggles
        const gifCheckbox = document.getElementById('generateGif');
        const webmCheckbox = document.getElementById('generateWebm');
        const stickerCheckbox = document.getElementById('generateSticker');

        gifCheckbox.checked = p.gif;
        webmCheckbox.checked = p.webm;
        stickerCheckbox.checked = p.sticker;

        // Fire change events to update form opacity
        gifCheckbox.dispatchEvent(new Event('change'));
        webmCheckbox.dispatchEvent(new Event('change'));
        stickerCheckbox.dispatchEvent(new Event('change'));

        updateStickerDims();
    }

    // Preset bar click handler
    document.getElementById('presetBar').addEventListener('click', (e) => {
        const pill = e.target.closest('.preset-pill');
        if (!pill) return;
        applyPreset(pill.dataset.preset);
    });

    // Switch to 'Custom' when user manually changes any setting
    function switchToCustom() {
        if (activePreset !== 'custom') {
            activePreset = 'custom';
            document.querySelectorAll('.preset-pill').forEach(pill => {
                pill.classList.toggle('active', pill.dataset.preset === 'custom');
            });
        }
    }

    ['gifWidth', 'gifHeight', 'fps', 'duration', 'telegramSize'].forEach(id => {
        document.getElementById(id).addEventListener('input', switchToCustom);
    });
    ['generateGif', 'generateWebm', 'generateSticker'].forEach(id => {
        document.getElementById(id).addEventListener('change', () => {
            // Only switch to custom if user manually clicks (not from applyPreset)
            if (document.getElementById(id) === document.activeElement) {
                switchToCustom();
            }
        });
    });

    // ── DOM References ──
    const dropZone = document.getElementById('dropZone');
    const browseLink = document.getElementById('browseLink');
    const fileInput = document.getElementById('fileInput');
    const fileInfo = document.getElementById('fileInfo');
    const fileName = document.getElementById('fileName');
    const fileSize = document.getElementById('fileSize');
    const removeFile = document.getElementById('removeFile');
    const svgPreviewArea = document.getElementById('svgPreviewArea');
    const svgPreview = document.getElementById('svgPreview');
    const convertBtn = document.getElementById('convertBtn');
    const progressSection = document.getElementById('progressSection');
    const progressBar = document.getElementById('progressBar');
    const progressText = document.getElementById('progressText');
    const errorMessage = document.getElementById('errorMessage');
    const resultsSection = document.getElementById('resultsSection');
    const resultsGrid = document.getElementById('resultsGrid');

    // Batch DOM
    const batchInputSection = document.getElementById('batchInputSection');
    const batchInputGrid = document.getElementById('batchInputGrid');
    const batchOutputSection = document.getElementById('batchOutputSection');
    const batchOutputTitle = document.getElementById('batchOutputTitle');
    const batchOutputGrid = document.getElementById('batchOutputGrid');
    const batchCount = document.getElementById('batchCount');
    const batchActions = document.getElementById('batchActions');
    const downloadAllBtn = document.getElementById('downloadAllBtn');

    let selectedFile = null;
    let svgContent = null;
    let batchFiles = []; // { file, svgText, status, progress, results }
    let isBatchMode = false;

    // ── Aspect ratio state ──
    let svgOriginalWidth = 386;
    let svgOriginalHeight = 310;
    let aspectRatio = svgOriginalWidth / svgOriginalHeight;
    let updatingDimension = false;

    // ── File Handling ──
    browseLink.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('click', (e) => {
        if (e.target !== browseLink) fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length) handleFiles(e.target.files);
    });

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        const files = e.dataTransfer.files;
        if (files.length) handleFiles(files);
    });

    removeFile.addEventListener('click', clearFile);

    function handleFiles(fileList) {
        // Filter to SVG files only
        const svgFiles = Array.from(fileList).filter(f =>
            f.name.toLowerCase().endsWith('.svg') || f.type === 'image/svg+xml'
        );

        if (svgFiles.length === 0) {
            showError('Please select SVG file(s).');
            return;
        }

        hideError();

        // If we only have 1 file AND we are currently empty, go to single mode
        if (svgFiles.length === 1 && batchFiles.length === 0 && !selectedFile) {
            // ── Single file mode ──
            isBatchMode = false;
            batchInputSection.style.display = 'none';
            batchFiles = [];
            handleSingleFile(svgFiles[0]);
        } else {
            // ── Batch mode ──
            isBatchMode = true;
            fileInfo.classList.remove('active');
            svgPreviewArea.classList.remove('active');
            svgPreview.innerHTML = '';

            // If there's an existing single file, move it to batch queue first
            if (selectedFile) {
                const existingFile = {
                    id: Date.now() + Math.random().toString(36).substr(2, 9),
                    file: selectedFile,
                    svgText: svgContent,
                    status: 'pending',
                    progress: 0,
                    results: null,
                    errorMsg: null
                };
                batchFiles.push(existingFile);
                selectedFile = null;
                svgContent = null;
            }

            const newFiles = svgFiles.map(file => ({
                id: Date.now() + Math.random().toString(36).substr(2, 9),
                file,
                svgText: null,
                status: 'pending', // pending | processing | done | error
                progress: 0,
                results: null,
                errorMsg: null
            }));

            // Read all new SVG texts, then render queue
            const readPromises = newFiles.map((entry) => {
                return new Promise((resolve) => {
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        entry.svgText = e.target.result;
                        resolve();
                    };
                    reader.onerror = () => resolve(); // don't block on read errors
                    reader.readAsText(entry.file);
                });
            });

            Promise.all(readPromises).then(() => {
                batchFiles.push(...newFiles);
                updateBatchUI();
            });
        }
    }

    function updateBatchUI() {
        if (batchFiles.length === 0) {
            clearFile();
            return;
        }
        batchInputSection.style.display = '';
        document.getElementById('batchCount').textContent = `${batchFiles.length} files`;
        batchActions.style.display = 'none';
        batchOutputSection.style.display = 'none';
        batchOutputGrid.innerHTML = '';
        convertBtn.disabled = false;
        convertBtn.innerHTML = `<span class="btn-icon">⚡</span> Convert ${batchFiles.length} Files`;
        resultsSection.classList.remove('active');

        // Ensure dropzone stays visible, but maybe indicate it's for adding more files
        dropZone.style.display = '';
        document.querySelector('.drop-zone p').innerHTML = 'Drag & drop more SVGs here or <span class="highlight">browse</span>';

        renderBatchInputGrid();
    }

    window.removeBatchItem = function (id) {
        batchFiles = batchFiles.filter(item => item.id !== id);
        updateBatchUI();
    };

    function handleSingleFile(file) {
        if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
            showError('Please select an SVG file.');
            return;
        }

        selectedFile = file;
        fileName.textContent = file.name;
        fileSize.textContent = formatFileSize(file.size);
        fileInfo.classList.add('active');
        dropZone.style.display = 'none';
        convertBtn.disabled = false;
        hideError();

        const reader = new FileReader();
        reader.onload = (e) => {
            svgContent = e.target.result;
            svgPreview.innerHTML = svgContent;
            svgPreviewArea.classList.add('active');
            autoDetectFromSVG(svgContent);
        };
        reader.readAsText(file);
    }

    function autoDetectFromSVG(text) {
        const durationMatch = text.match(/animation:\s*[\w-]+\s+([\d.]+)s/i);
        if (durationMatch) {
            document.getElementById('duration').value = parseFloat(durationMatch[1]);
        }

        const widthMatch = text.match(/width="(\d+)"/);
        const heightMatch = text.match(/height="(\d+)"/);
        if (widthMatch && heightMatch) {
            svgOriginalWidth = parseInt(widthMatch[1]);
            svgOriginalHeight = parseInt(heightMatch[1]);
            aspectRatio = svgOriginalWidth / svgOriginalHeight;

            document.getElementById('gifWidth').value = svgOriginalWidth;
            document.getElementById('gifHeight').value = svgOriginalHeight;
        }

        updateStickerDims();
    }

    function clearFile() {
        selectedFile = null;
        svgContent = null;
        fileInput.value = '';
        fileInfo.classList.remove('active');
        svgPreviewArea.classList.remove('active');
        svgPreview.innerHTML = '';
        dropZone.style.display = '';
        convertBtn.disabled = true;
        convertBtn.innerHTML = '<span class="btn-icon">⚡</span> Convert SVG';
        resultsSection.classList.remove('active');
        // Reset batch state
        isBatchMode = false;
        batchFiles = [];
        batchInputSection.style.display = 'none';
        batchInputGrid.innerHTML = '';
        batchOutputSection.style.display = 'none';
        batchOutputGrid.innerHTML = '';
        batchActions.style.display = 'none';
        document.querySelector('.drop-zone p').innerHTML = 'Drag & drop SVGs here or <span class="highlight">browse</span>';
        hideError();
    }

    // ── Batch Input Grid Rendering ──
    function renderBatchInputGrid() {
        batchInputGrid.innerHTML = '';
        batchFiles.forEach((entry, idx) => {
            const thumbSvg = entry.svgText
                ? entry.svgText.replace(/<script[\s\S]*?<\/script>/gi, '')
                : '';

            const item = document.createElement('div');
            item.className = 'batch-input-card';
            item.innerHTML = `
                <button class="batch-remove-btn" onclick="removeBatchItem('${entry.id}')" title="Remove file">✕</button>
                <div class="batch-input-thumb">${thumbSvg}</div>
                <div class="batch-input-name" title="${entry.file.name}">${entry.file.name}</div>
            `;
            batchInputGrid.appendChild(item);
        });
    }

    // ── Aspect Ratio Lock ──
    const gifWidthInput = document.getElementById('gifWidth');
    const gifHeightInput = document.getElementById('gifHeight');
    const lockAspectRatio = document.getElementById('lockAspectRatio');

    gifWidthInput.addEventListener('input', () => {
        if (lockAspectRatio.checked && !updatingDimension) {
            updatingDimension = true;
            const w = parseInt(gifWidthInput.value) || 1;
            gifHeightInput.value = Math.round(w / aspectRatio);
            updatingDimension = false;
        }
        updateStickerDims();
    });

    gifHeightInput.addEventListener('input', () => {
        if (lockAspectRatio.checked && !updatingDimension) {
            updatingDimension = true;
            const h = parseInt(gifHeightInput.value) || 1;
            gifWidthInput.value = Math.round(h * aspectRatio);
            updatingDimension = false;
        }
        updateStickerDims();
    });

    lockAspectRatio.addEventListener('change', () => {
        if (lockAspectRatio.checked) {
            const w = parseInt(gifWidthInput.value) || 1;
            const h = parseInt(gifHeightInput.value) || 1;
            aspectRatio = w / h;
        }
    });

    // ── Sticker dimensions preview ──
    function updateStickerDims() {
        const w = parseInt(gifWidthInput.value) || svgOriginalWidth;
        const h = parseInt(gifHeightInput.value) || svgOriginalHeight;
        const ar = w / h;
        let sW, sH;
        if (ar >= 1) {
            sW = 512;
            sH = Math.round(512 / ar);
        } else {
            sH = 512;
            sW = Math.round(512 * ar);
        }
        document.getElementById('stickerDims').textContent = `${sW} × ${sH}`;
    }

    // ── Conversion (Client-Side!) ──
    convertBtn.addEventListener('click', () => {
        if (isBatchMode) {
            startBatchConversion();
        } else {
            startConversion();
        }
    });

    async function startConversion() {
        if (!svgContent) return;

        const generateGif = document.getElementById('generateGif').checked;
        const generateWebm = document.getElementById('generateWebm').checked;
        const generateSticker = document.getElementById('generateSticker').checked;

        if (!generateGif && !generateWebm && !generateSticker) {
            showError('Please enable at least one output format.');
            return;
        }

        const gifW = parseInt(document.getElementById('gifWidth').value) || 386;
        const gifH = parseInt(document.getElementById('gifHeight').value) || 310;
        const fps = parseInt(document.getElementById('fps').value) || 30;
        const duration = parseFloat(document.getElementById('duration').value) || 2;
        const telegramSize = parseInt(document.getElementById('telegramSize').value) || 100;

        convertBtn.disabled = true;
        convertBtn.innerHTML = '<span class="btn-icon">⏳</span> Processing…';
        progressSection.classList.add('active');
        resultsSection.classList.remove('active');
        progressBar.style.width = '0%';
        hideError();

        try {
            const results = await Converter.convert(svgContent, {
                generateGif,
                generateWebm,
                generateSticker,
                gifWidth: gifW,
                gifHeight: gifH,
                fps,
                duration,
                telegramSize,
                stickerSourceW: gifW,
                stickerSourceH: gifH,
            }, (type, ...args) => {
                // Progress callback
                if (type === 'status') {
                    progressText.textContent = args[0];
                } else if (type === 'capture') {
                    const [frame, total] = args;
                    const pct = Math.round((frame / total) * 40); // Capture = 0-40%
                    progressBar.style.width = pct + '%';
                    progressText.textContent = `Capturing frame ${frame}/${total}…`;
                } else if (type === 'gif') {
                    const [done, total] = args;
                    const pct = 40 + Math.round((done / total) * 30); // GIF = 40-70%
                    progressBar.style.width = pct + '%';
                    progressText.textContent = `Encoding GIF… ${done}%`;
                } else if (type === 'webm') {
                    const [frame, total] = args;
                    const pct = 70 + Math.round((frame / total) * 30); // WebM = 70-100%
                    progressBar.style.width = pct + '%';
                    progressText.textContent = `Encoding WebM… ${frame}/${total}`;
                }
            });

            progressBar.style.width = '100%';
            progressText.textContent = 'Done! ✨';

            setTimeout(() => {
                progressSection.classList.remove('active');
                showResults(results);
            }, 600);

        } catch (err) {
            progressSection.classList.remove('active');
            showError(err.message || 'Something went wrong during conversion.');
        } finally {
            convertBtn.disabled = false;
            convertBtn.innerHTML = '<span class="btn-icon">⚡</span> Convert SVG';
        }
    }

    // ── Batch Conversion ──
    async function startBatchConversion() {
        const generateGif = document.getElementById('generateGif').checked;
        const generateWebm = document.getElementById('generateWebm').checked;
        const generateSticker = document.getElementById('generateSticker').checked;

        if (!generateGif && !generateWebm && !generateSticker) {
            showError('Please enable at least one output format.');
            return;
        }

        const gifW = parseInt(document.getElementById('gifWidth').value) || 386;
        const gifH = parseInt(document.getElementById('gifHeight').value) || 310;
        const fps = parseInt(document.getElementById('fps').value) || 30;
        const duration = parseFloat(document.getElementById('duration').value) || 2;
        const telegramSize = parseInt(document.getElementById('telegramSize').value) || 100;

        convertBtn.disabled = true;
        convertBtn.innerHTML = '<span class="btn-icon">⏳</span> Converting…';
        hideError();

        // Prepare output grid
        batchOutputSection.style.display = '';
        batchOutputGrid.innerHTML = '';
        batchOutputTitle.innerHTML = `Processing <span id="batchOutputCount">0/${batchFiles.length}</span>`;
        document.querySelector('#batchOutputSection .icon').textContent = '⏳';
        batchActions.style.display = 'none';

        batchFiles.forEach((entry, idx) => {
            entry.results = {}; // initialize empty results
            const card = document.createElement('div');
            card.className = 'batch-output-card pending';
            card.id = `batch-output-${idx}`;

            let placeholdersHtml = '';
            if (generateGif) placeholdersHtml += buildPlaceholderHtml(idx, 'gif', 'GIF');
            if (generateWebm) placeholdersHtml += buildPlaceholderHtml(idx, 'webm', 'Emoji WebM');
            if (generateSticker) placeholdersHtml += buildPlaceholderHtml(idx, 'sticker', 'Sticker');

            card.innerHTML = `
                <div class="batch-output-header">
                    <div class="batch-output-name">${entry.file.name}</div>
                    <div class="batch-output-status" id="batch-output-status-${idx}">Pending</div>
                </div>
                <div class="batch-output-body">
                    <div class="batch-results-grid" id="batch-results-${idx}">${placeholdersHtml}</div>
                </div>
                <div class="batch-error-msg" id="batch-error-${idx}" style="display: none;"></div>
            `;
            batchOutputGrid.appendChild(card);
        });

        for (let i = 0; i < batchFiles.length; i++) {
            const entry = batchFiles[i];
            if (!entry.svgText) {
                entry.status = 'error';
                entry.errorMsg = 'Failed to read file';
                updateBatchItem(i);
                continue;
            }

            entry.status = 'processing';
            entry.progress = 0;
            updateBatchItem(i);

            // Scroll the current processing item into view safely
            const currentItem = document.getElementById(`batch-output-${i}`);
            if (currentItem) {
                currentItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }

            try {
                let currentFormat = 'setup';
                const results = await Converter.convert(entry.svgText, {
                    generateGif,
                    generateWebm,
                    generateSticker,
                    gifWidth: gifW,
                    gifHeight: gifH,
                    fps,
                    duration,
                    telegramSize,
                    stickerSourceW: gifW,
                    stickerSourceH: gifH,
                }, (type, ...args) => {
                    if (type === 'status') {
                        const msg = args[0];
                        if (msg.includes('GIF')) currentFormat = 'gif';
                        else if (msg.includes('Emoji')) currentFormat = 'webm';
                        else if (msg.includes('Sticker')) currentFormat = 'sticker';
                        else if (msg.includes('Capturing animation')) currentFormat = 'gif';
                        entry.progress = 0; // reset local format progress
                    } else if (type === 'capture') {
                        const pct = Math.round((args[0] / args[1]) * 40);
                        updatePlaceholderProgress(i, currentFormat, pct);
                    } else if (type === 'gif') {
                        const pct = 40 + Math.round((args[0] / 100) * 60);
                        updatePlaceholderProgress(i, currentFormat, pct);
                    } else if (type === 'webm') {
                        const pct = 40 + Math.round((args[0] / args[1]) * 60);
                        updatePlaceholderProgress(i, currentFormat, pct);
                    } else if (type === 'format-ready') {
                        const { format, result } = args[0];
                        entry.results[format] = result;
                        finalizeFormatResult(i, format, result);
                    }
                    updateBatchItemProgress(i);
                });

                entry.status = 'done';
                entry.progress = 100;
                // Results are already populated incrementally, so we just merge
                entry.results = { ...entry.results, ...results };
            } catch (err) {
                entry.status = 'error';
                entry.errorMsg = err.message || 'Conversion failed';
            }
            updateBatchItem(i);

            const doneCount = batchFiles.filter(f => f.status === 'done').length;
            document.getElementById('batchOutputCount').textContent = `${doneCount}/${batchFiles.length}`;

            // Progressive: show Download All as soon as first file completes
            if (doneCount > 0) {
                batchActions.style.display = '';
            }
        }

        convertBtn.disabled = false;
        convertBtn.innerHTML = `<span class="btn-icon">⚡</span> Convert ${batchFiles.length} Files`;
        batchOutputTitle.innerHTML = `Conversion Results <span id="batchOutputCount">${batchFiles.length}/${batchFiles.length}</span>`;
        document.querySelector('#batchOutputSection .icon').innerHTML = '🚀';
    }

    function buildPlaceholderHtml(idx, format, label) {
        return `
            <div class="batch-result-card placeholder-card" id="format-placeholder-${idx}-${format}">
                <div class="batch-result-preview">
                    <div class="batch-progress-circle" style="width: 44px; height: 44px; margin: auto;">
                        <svg viewBox="0 0 36 36">
                            <path class="circle-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                            <path class="circle-path" id="placeholder-path-${idx}-${format}" stroke-dasharray="0, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                        </svg>
                    </div>
                </div>
                <div class="batch-result-info">
                    <span class="batch-result-label">${label}</span>
                    <span class="batch-result-size" id="placeholder-text-${idx}-${format}">Waiting...</span>
                    <!-- Spacer so that sizes remain stable -->
                    <span class="batch-tg-badge spacer" style="visibility: hidden;">✓ OK</span>
                </div>
                <!-- Spacer button -->
                <span class="batch-download-btn" style="opacity: 0.3; cursor: not-allowed; margin-top: auto;">⬇ Download</span>
            </div>
        `;
    }

    function updatePlaceholderProgress(idx, format, pct) {
        if (!format || format === 'setup') return;
        const text = document.getElementById(`placeholder-text-${idx}-${format}`);
        const path = document.getElementById(`placeholder-path-${idx}-${format}`);
        if (text && path) {
            text.textContent = `${pct}%`;
            path.setAttribute('stroke-dasharray', `${pct}, 100`);

            // Highlight card subtly when processing
            const card = document.getElementById(`format-placeholder-${idx}-${format}`);
            if (card) {
                card.style.borderColor = 'var(--accent-blue)';
            }
        }
    }

    function updateBatchItemProgress(idx) {
        const entry = batchFiles[idx];
        const statusEl = document.getElementById(`batch-output-status-${idx}`);

        if (entry.status === 'processing') {
            statusEl.textContent = 'Converting…';
        }
    }

    function updateBatchItem(idx) {
        const entry = batchFiles[idx];
        const card = document.getElementById(`batch-output-${idx}`);
        const statusEl = document.getElementById(`batch-output-status-${idx}`);
        const errorEl = document.getElementById(`batch-error-${idx}`);

        if (card) {
            card.className = `batch-output-card ${entry.status}`;
        }

        if (entry.status === 'done') {
            statusEl.textContent = '✓ Done';

            // Add per-file zip button if multiple formats
            let zipBtnEl = document.getElementById(`batch-zip-btn-${idx}`);
            if (!zipBtnEl && entry.results && Object.keys(entry.results).length > 1) {
                zipBtnEl = document.createElement('button');
                zipBtnEl.className = 'batch-download-btn per-file-zip-btn';
                zipBtnEl.id = `batch-zip-btn-${idx}`;
                zipBtnEl.innerHTML = '📦 ZIP';
                zipBtnEl.onclick = () => downloadSingleFileZip(idx);

                const header = card.querySelector('.batch-output-header');
                if (header) {
                    header.insertBefore(zipBtnEl, statusEl);
                }
            }
        } else if (entry.status === 'error') {
            statusEl.textContent = '✗ Error';
            if (errorEl) {
                errorEl.style.display = 'block';
                errorEl.textContent = `❌ ${entry.errorMsg}`;
            }
        }
    }
    function finalizeFormatResult(idx, format, result) {
        const placeholder = document.getElementById(`format-placeholder-${idx}-${format}`);
        if (!placeholder) return;

        let label = '';
        let okBadge = '<span class="batch-tg-badge spacer" style="visibility: hidden;">✓ OK</span>';

        // Wait briefly for smooth transition
        let url = URL.createObjectURL(result.blob);
        let previewHtml = '';

        if (format === 'gif') {
            label = 'GIF';
            previewHtml = `<img src="${url}" alt="GIF">`;
        } else if (format === 'webm') {
            label = 'Emoji WebM';
            const ok = result.meetsTelegramLimit;
            okBadge = `<span class="batch-tg-badge ${ok ? 'pass' : 'fail'}">${ok ? '✓ OK' : '⚠ >256KB'}</span>`;
            previewHtml = `<video src="${url}" autoplay loop muted playsinline></video>`;
        } else if (format === 'sticker') {
            label = 'Sticker';
            const ok = result.meetsTelegramLimit;
            okBadge = `<span class="batch-tg-badge ${ok ? 'pass' : 'fail'}">${ok ? '✓ OK' : '⚠ >256KB'}</span>`;
            previewHtml = `<video src="${url}" autoplay loop muted playsinline></video>`;
        }

        const sizeStr = format === 'sticker' ? `${result.size} · ${result.dimensions}` : result.size;

        const card = document.createElement('div');
        card.className = 'batch-result-card';
        card.innerHTML = `
            <div class="batch-result-preview">${previewHtml}</div>
            <div class="batch-result-info">
                <span class="batch-result-label">${label}</span>
                <span class="batch-result-size">${sizeStr}</span>
                ${okBadge}
            </div>
            <a href="${url}" download="${result.filename}" class="batch-download-btn" style="margin-top: auto;">⬇ Download</a>
        `;
        placeholder.replaceWith(card);
    }

    // ── Download All as ZIP ──
    downloadAllBtn.addEventListener('click', downloadAllAsZip);

    window.downloadSingleFileZip = async function (idx) {
        const entry = batchFiles[idx];
        if (!entry || entry.status !== 'done' || !entry.results) return;

        if (typeof JSZip === 'undefined') {
            showError('JSZip not loaded.');
            return;
        }

        const zipBtn = document.getElementById(`batch-zip-btn-${idx}`);
        if (zipBtn) {
            zipBtn.disabled = true;
            zipBtn.innerHTML = '⏳...';
        }

        const zip = new JSZip();
        const baseName = entry.file.name.replace(/\.svg$/i, '');

        if (entry.results.gif) zip.file(entry.results.gif.filename, entry.results.gif.blob);
        if (entry.results.webm) zip.file(entry.results.webm.filename, entry.results.webm.blob);
        if (entry.results.sticker) zip.file(entry.results.sticker.filename, entry.results.sticker.blob);

        try {
            const blob = await zip.generateAsync({ type: 'blob' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${baseName}-tgmoji.zip`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            console.error('ZIP creation failed:', err);
        } finally {
            if (zipBtn) {
                zipBtn.disabled = false;
                zipBtn.innerHTML = '📦 ZIP';
            }
        }
    };

    async function downloadAllAsZip() {
        if (typeof JSZip === 'undefined') {
            showError('JSZip not loaded. Cannot create ZIP archive.');
            return;
        }

        downloadAllBtn.disabled = true;
        downloadAllBtn.innerHTML = '<span class="btn-icon">⏳</span> Creating ZIP…';

        const zip = new JSZip();

        batchFiles.forEach((entry, idx) => {
            if (entry.status !== 'done' || !entry.results) return;

            const baseName = entry.file.name.replace(/\.svg$/i, '');

            if (entry.results.gif) {
                zip.file(`${baseName}/${entry.results.gif.filename}`, entry.results.gif.blob);
            }
            if (entry.results.webm) {
                zip.file(`${baseName}/${entry.results.webm.filename}`, entry.results.webm.blob);
            }
            if (entry.results.sticker) {
                zip.file(`${baseName}/${entry.results.sticker.filename}`, entry.results.sticker.blob);
            }
        });

        try {
            const blob = await zip.generateAsync({ type: 'blob' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'tgmoji-batch.zip';
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            showError('Failed to create ZIP: ' + err.message);
        }

        downloadAllBtn.disabled = false;
        downloadAllBtn.innerHTML = '<span class="btn-icon">📦</span> Download All as ZIP';
    }

    // ── Results Display ──
    function showResults(results) {
        resultsGrid.innerHTML = '';

        if (results.gif) {
            const url = URL.createObjectURL(results.gif.blob);
            const card = document.createElement('div');
            card.className = 'result-card';
            card.innerHTML = `
        <div class="result-preview">
          <img src="${url}" alt="GIF output">
        </div>
        <div class="result-label gif">Animated GIF</div>
        <div class="result-size">${results.gif.size}</div>
        <a href="${url}" download="${results.gif.filename}" class="download-btn gif-btn">
          ⬇ Download GIF
        </a>
      `;
            resultsGrid.appendChild(card);
        }

        if (results.webm) {
            const url = URL.createObjectURL(results.webm.blob);
            const telegramOk = results.webm.meetsTelegramLimit;
            const card = document.createElement('div');
            card.className = 'result-card';
            card.innerHTML = `
        <div class="result-preview">
          <video src="${url}" autoplay loop muted playsinline></video>
        </div>
        <div class="result-label webm">Telegram Emoji WebM</div>
        <div class="result-size">${results.webm.size}</div>
        <div class="telegram-badge ${telegramOk ? 'pass' : 'fail'}">
          ${telegramOk ? '✓ Within 256 KB limit' : '⚠ Exceeds 256 KB limit'}
        </div>
        <a href="${url}" download="${results.webm.filename}" class="download-btn webm-btn">
          ⬇ Download WebM
        </a>
      `;
            resultsGrid.appendChild(card);
        }

        if (results.sticker) {
            const url = URL.createObjectURL(results.sticker.blob);
            const stickerOk = results.sticker.meetsTelegramLimit;
            const card = document.createElement('div');
            card.className = 'result-card';
            card.innerHTML = `
        <div class="result-preview">
          <video src="${url}" autoplay loop muted playsinline></video>
        </div>
        <div class="result-label sticker">Telegram Sticker WebM</div>
        <div class="result-size">${results.sticker.size} · ${results.sticker.dimensions}</div>
        <div class="telegram-badge ${stickerOk ? 'pass' : 'fail'}">
          ${stickerOk ? '✓ Within 256 KB limit' : '⚠ Exceeds 256 KB limit'}
        </div>
        <a href="${url}" download="${results.sticker.filename}" class="download-btn sticker-btn">
          ⬇ Download Sticker
        </a>
      `;
            resultsGrid.appendChild(card);
        }

        resultsSection.classList.add('active');
    }

    // ── Utils ──
    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function showError(msg) {
        errorMessage.textContent = msg;
        errorMessage.classList.add('active');
    }

    function hideError() {
        errorMessage.classList.remove('active');
        errorMessage.textContent = '';
    }

    // ── Toggle settings visibility ──
    document.getElementById('generateGif').addEventListener('change', (e) => {
        document.getElementById('gifForm').style.opacity = e.target.checked ? '1' : '0.3';
        document.getElementById('gifForm').style.pointerEvents = e.target.checked ? 'auto' : 'none';
    });

    document.getElementById('generateWebm').addEventListener('change', (e) => {
        document.getElementById('webmForm').style.opacity = e.target.checked ? '1' : '0.3';
        document.getElementById('webmForm').style.pointerEvents = e.target.checked ? 'auto' : 'none';
    });

    document.getElementById('generateSticker').addEventListener('change', (e) => {
        document.getElementById('stickerForm').style.opacity = e.target.checked ? '1' : '0.3';
        document.getElementById('stickerForm').style.pointerEvents = e.target.checked ? 'auto' : 'none';
    });

})();
