
"use strict";

document.addEventListener("DOMContentLoaded", () => {

    // =====================================
    // VAANI: DOM ELEMENTS
    // =====================================

    const micButton = document.getElementById("micButton");
    const micTitle = micButton?.querySelector(".mic-title");
    const micSubtitle = micButton?.querySelector(".mic-subtitle");

    const statusText = document.getElementById("status");
    const complaintText = document.getElementById("complaintText");
    const languageSelect = document.getElementById("language");
    const voicePreview = document.getElementById("voicePreview");

    const mobileNumberInput = document.getElementById("mobileNumber");
    const imageUpload = document.getElementById("imageUpload");

    const categoryButtons = document.querySelectorAll(".category");
    const selectedCategoryText = document.getElementById("selectedCategory");
    const categoryInput = document.getElementById("categoryInput");

    const locationButton = document.getElementById("locationButton");
    const locationStatus = document.getElementById("locationStatus");
    const latitudeInput = document.getElementById("latitude");
    const longitudeInput = document.getElementById("longitude");

    const complaintForm = document.getElementById("complaintForm");
    const submissionResult = document.getElementById("submissionResult");
    const submitButton = document.getElementById("submitButton");

    const trackForm = document.getElementById("trackForm");
    const complaintIdInput = document.getElementById("complaintIdInput");
    const trackingResult = document.getElementById("trackingResult");
    const trackButton = document.getElementById("trackButton");


    // =====================================
    // COMMON HELPERS
    // =====================================

    function setMessage(element, message, type = "") {
        if (!element) return;

        element.textContent = message;
        element.classList.remove("success", "error");

        if (type) {
            element.classList.add(type);
        }
    }

    function triggerDescriptionInput() {
        if (!complaintText) return;

        complaintText.dispatchEvent(
            new Event("input", { bubbles: true })
        );
    }

    async function readJsonResponse(response) {
        const contentType = response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
            throw new Error(
                "The server returned an invalid response. Please refresh and try again."
            );
        }

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message ||
                result.error ||
                `Request failed. HTTP ${response.status}`
            );
        }

        return result;
    }


    // =====================================
    // VOICE RECOGNITION
    // =====================================

    const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

    let recognition = null;
    let isListening = false;
    let voiceErrorOccurred = false;

    function updateMicButton(listening) {
        isListening = listening;

        if (!micButton) return;

        micButton.setAttribute("aria-pressed", String(listening));

        if (micTitle) {
            micTitle.textContent = listening
                ? "Stop Listening"
                : "Tap and Speak";
        }

        if (micSubtitle) {
            micSubtitle.textContent = listening
                ? "Listening to your voice..."
                : "AI Voice Ready";
        }

        micButton.classList.toggle("listening", listening);
    }

    function appendRecognizedText(text) {
        if (!complaintText || !text.trim()) return;

        const existingText = complaintText.value.trim();
        const newText = text.trim();

        complaintText.value = existingText
            ? `${existingText} ${newText}`
            : newText;

        complaintText.dispatchEvent(
            new Event("input", { bubbles: true })
        );
    }

    if (SpeechRecognition && micButton) {

        recognition = new SpeechRecognition();

        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        micButton.addEventListener("click", () => {

            if (isListening) {
                setMessage(statusText, "Stopping voice recognition...");
                recognition.stop();
                return;
            }

            recognition.lang = languageSelect?.value || "en-IN";
            voiceErrorOccurred = false;

            if (voicePreview) {
                voicePreview.textContent = "";
            }

            try {
                recognition.start();
            } catch (error) {
                console.error("Microphone start error:", error);

                setMessage(
                    statusText,
                    "Unable to start the microphone. Please try again.",
                    "error"
                );
            }
        });

        recognition.onstart = () => {
            updateMicButton(true);

            if (voicePreview) {
                voicePreview.textContent = "";
            }

            setMessage(
                statusText,
                "Listening... Speak your complaint clearly."
            );
        };

        recognition.onresult = (event) => {

            let interimTranscript = "";
            let finalParts = [];

            for (let i = event.resultIndex; i < event.results.length; i++) {

                const transcript =
                    event.results[i][0].transcript.trim();

                if (!transcript) continue;

                if (event.results[i].isFinal) {
                    finalParts.push(transcript);
                } else {
                    interimTranscript += transcript + " ";
                }
            }

            // Append only newly finalized speech.
            if (finalParts.length > 0) {
                appendRecognizedText(finalParts.join(" "));
            }

            // Show live speech preview.
            if (voicePreview) {
                voicePreview.textContent = interimTranscript.trim()
                    ? "Recognizing: " + interimTranscript.trim()
                    : "";
            }
        };

        recognition.onerror = (event) => {

            console.error("Speech recognition error:", event.error);
            voiceErrorOccurred = true;

            const errorMessages = {
                "not-allowed":
                    "Microphone permission denied. Allow microphone access in your browser.",

                "service-not-allowed":
                    "Speech recognition service is not allowed.",

                "no-speech":
                    "No speech detected. Please try speaking again.",

                "audio-capture":
                    "No microphone detected. Check your microphone connection.",

                "network":
                    "Network error. Check your internet connection.",

                "aborted":
                    "Voice recognition was stopped."
            };

            setMessage(
                statusText,
                errorMessages[event.error] ||
                "Voice recognition error: " + event.error,
                "error"
            );
        };

        recognition.onend = () => {

            updateMicButton(false);

            if (voicePreview) {
                voicePreview.textContent = "";
            }

            if (voiceErrorOccurred) return;

            if (complaintText?.value.trim()) {
                setMessage(
                    statusText,
                    "Voice captured successfully! You can edit your complaint.",
                    "success"
                );
            } else {
                setMessage(
                    statusText,
                    "Voice recognition stopped."
                );
            }
        };

        if (languageSelect) {
            languageSelect.addEventListener("change", () => {

                if (isListening) {
                    setMessage(
                        statusText,
                        "Changing language. Please start the microphone again."
                    );

                    recognition.stop();
                } else {
                    setMessage(
                        statusText,
                        "Language selected. Tap the microphone and speak."
                    );
                }
            });
        }

    } else if (micButton) {

        micButton.disabled = true;

        setMessage(
            statusText,
            "Speech recognition is not supported. Please use Google Chrome.",
            "error"
        );

        if (micTitle) {
            micTitle.textContent = "Voice Not Supported";
        }

        if (micSubtitle) {
            micSubtitle.textContent = "Use Google Chrome";
        }
    }


    // =====================================
    // CATEGORY SELECTION
    // =====================================

    let selectedCategory = "";

    function selectCategory(category, source = "manual") {

        selectedCategory = category;

        if (categoryInput) {
            categoryInput.value = category;
        }

        categoryButtons.forEach((button) => {
            const selected = button.dataset.category === category;

            button.classList.toggle("selected", selected);
            button.setAttribute("aria-pressed", String(selected));
        });

        if (selectedCategoryText) {
            selectedCategoryText.textContent =
                source === "auto"
                    ? "Automatically detected: " + category
                    : "Selected Category: " + category;
        }
    }

    function clearCategorySelection(message = "No category selected") {

        selectedCategory = "";

        if (categoryInput) {
            categoryInput.value = "";
        }

        categoryButtons.forEach((button) => {
            button.classList.remove("selected");
            button.setAttribute("aria-pressed", "false");
        });

        if (selectedCategoryText) {
            selectedCategoryText.textContent = message;
        }
    }


    // =====================================
    // AUTOMATIC CATEGORY DETECTION
    // =====================================

    const categoryKeywords = {

        "Garbage": [
            "garbage", "trash", "waste", "rubbish", "dustbin",
            "dump", "litter", "dirty area", "dirty surroundings",
            "garbage collection", "waste collection",
            "overflowing dustbin", "kooda", "kachra",
            "చెత్త", "చెత్త కుప్ప", "కచ్ఛర",
            "कचरा", "कूड़ा", "कूड़ेदान"
        ],

        "Potholes": [
            "pothole", "potholes", "road damage", "road damaged",
            "broken road", "damaged road", "bad road",
            "road is damaged", "road has holes", "holes on the road",
            "uneven road", "గుంత", "గుంతలు", "రోడ్డు పాడైంది",
            "రోడ్డుపై గుంతలు", "सड़क में गड्ढे",
            "सड़क खराब", "गड्ढा", "गड्ढे"
        ],

        "Water Leakage": [
            "water leakage", "water leak", "water is leaking",
            "leaking water", "pipe leak", "pipe leakage",
            "pipeline leak", "pipeline leakage", "broken pipe",
            "burst pipe", "water pipe broken", "tap leaking",
            "tap leakage", "నీటి లీకేజీ", "నీరు లీక్",
            "పైపు లీక్", "పైప్ లీకేజ్",
            "पानी का रिसाव", "पानी लीक", "पाइप लीक",
            "नल से पानी"
        ],

        "Streetlights": [
            "streetlight", "streetlights", "street light",
            "street lights", "street lamp", "street lamps",
            "light not working", "lights not working",
            "street light not working", "streetlights not working",
            "no street light", "no streetlights",
            "street light is off", "street lights are off",
            "dark street", "dark road", "road is dark",
            "వీధి దీపం", "వీధి దీపాలు",
            "లైట్ పనిచేయడం లేదు", "స్ట్రీట్ లైట్",
            "स्ट्रीट लाइट", "सड़क की लाइट", "लाइट खराब"
        ]
    };

    function detectComplaintCategory(description) {

        const text = description
            .toLowerCase()
            .replace(/[.,!?;:]/g, " ")
            .replace(/\s+/g, " ")
            .trim();

        if (!text) return "";

        const scores = {};

        for (const [category, words] of Object.entries(categoryKeywords)) {

            scores[category] = 0;

            words.forEach((word) => {
                if (text.includes(word.toLowerCase())) {
                    scores[category]++;
                }
            });
        }

        let bestCategory = "";
        let highestScore = 0;

        for (const [category, score] of Object.entries(scores)) {

            if (score > highestScore) {
                highestScore = score;
                bestCategory = category;
            }
        }

        return highestScore > 0 ? bestCategory : "";
    }

    if (complaintText) {

        complaintText.addEventListener("input", () => {

            const description = complaintText.value.trim();

            if (!description) {
                clearCategorySelection();
                return;
            }

            const detectedCategory =
                detectComplaintCategory(description);

            if (detectedCategory) {
                selectCategory(detectedCategory, "auto");
            } else {
                clearCategorySelection(
                    "Category not detected. Please select manually."
                );
            }
        });
    }

    categoryButtons.forEach((button) => {

        button.addEventListener("click", () => {

            const category = button.dataset.category;

            if (category) {
                selectCategory(category, "manual");
            }
        });
    });


    // =====================================
    // LOCATION CAPTURE
    // =====================================

    if (locationButton) {

        locationButton.addEventListener("click", () => {

            if (!navigator.geolocation) {
                setMessage(
                    locationStatus,
                    "Location is not supported by your browser.",
                    "error"
                );
                return;
            }

            locationButton.disabled = true;

            setMessage(
                locationStatus,
                "Getting your location..."
            );

            navigator.geolocation.getCurrentPosition(

                (position) => {

                    if (latitudeInput) {
                        latitudeInput.value =
                            position.coords.latitude;
                    }

                    if (longitudeInput) {
                        longitudeInput.value =
                            position.coords.longitude;
                    }

                    setMessage(
                        locationStatus,
                        "Location captured successfully!",
                        "success"
                    );

                    locationButton.disabled = false;
                },

                (error) => {

                    console.error("Location error:", error);

                    const messages = {
                        1: "Location permission denied. Please allow location access.",
                        2: "Your location is currently unavailable.",
                        3: "Location request timed out. Please try again."
                    };

                    setMessage(
                        locationStatus,
                        messages[error.code] ||
                        "Unable to get your location.",
                        "error"
                    );

                    locationButton.disabled = false;
                },

                {
                    enableHighAccuracy: true,
                    timeout: 15000,
                    maximumAge: 0
                }
            );
        });
    }


    // =====================================
    // IMAGE VALIDATION
    // =====================================

    if (imageUpload) {

        imageUpload.addEventListener("change", () => {

            const file = imageUpload.files?.[0];

            if (!file) return;

            const allowedTypes = [
                "image/png",
                "image/jpeg",
                "image/webp"
            ];

            if (!allowedTypes.includes(file.type)) {

                setMessage(
                    submissionResult,
                    "Please select a PNG, JPG, JPEG or WEBP image.",
                    "error"
                );

                imageUpload.value = "";
                return;
            }

            if (file.size > 5 * 1024 * 1024) {

                setMessage(
                    submissionResult,
                    "Image size must be 5 MB or less.",
                    "error"
                );

                imageUpload.value = "";
                return;
            }

            setMessage(submissionResult, "");
        });
    }


    // =====================================
    // COMPLAINT SUBMISSION
    // =====================================

    if (complaintForm) {

        complaintForm.addEventListener("submit", async (event) => {

            event.preventDefault();

            const description = complaintText?.value.trim() || "";
            const mobileNumber = mobileNumberInput?.value.trim() || "";
            const category = selectedCategory;

            if (!description) {
                setMessage(
                    submissionResult,
                    "Please enter or speak your complaint.",
                    "error"
                );

                complaintText?.focus();
                return;
            }

            if (!category) {
                setMessage(
                    submissionResult,
                    "Please select a complaint category.",
                    "error"
                );

                return;
            }

            if (!/^[6-9]\d{9}$/.test(mobileNumber)) {
                setMessage(
                    submissionResult,
                    "Please enter a valid 10-digit Indian mobile number.",
                    "error"
                );

                mobileNumberInput?.focus();
                return;
            }

            const selectedFile = imageUpload?.files?.[0];

            if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
                setMessage(
                    submissionResult,
                    "Image size must be 5 MB or less.",
                    "error"
                );
                return;
            }

            const formData = new FormData(complaintForm);

            // The description textarea is outside the form in index.html.
            formData.set("description", description);
            formData.set("category", category);
            formData.set("mobile_number", mobileNumber);

            if (latitudeInput?.value) {
                formData.set("latitude", latitudeInput.value);
            }

            if (longitudeInput?.value) {
                formData.set("longitude", longitudeInput.value);
            }

            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = "Submitting...";
            }

            setMessage(submissionResult, "Submitting your complaint...");

            try {

                const response = await fetch("/api/complaints", {
                    method: "POST",
                    body: formData,
                    headers: {
                        "Accept": "application/json"
                    }
                });

                const result = await readJsonResponse(response);

                if (!result.success || !result.complaint_id) {
                    throw new Error(
                        result.message || "Complaint submission failed."
                    );
                }

                setMessage(
                    submissionResult,
                    `Complaint submitted successfully! Your Complaint ID is ${result.complaint_id}. Please save this ID to track your complaint.`,
                    "success"
                );

                // Reset the form and related fields.
                complaintForm.reset();

                if (complaintText) {
                    complaintText.value = "";
                }

                clearCategorySelection();

                if (latitudeInput) latitudeInput.value = "";
                if (longitudeInput) longitudeInput.value = "";

                if (locationStatus) {
                    setMessage(locationStatus, "Location not added");
                }

                if (voicePreview) {
                    voicePreview.textContent = "";
                }

                if (statusText) {
                    setMessage(
                        statusText,
                        "Click the microphone and speak your complaint."
                    );
                }

                if (imageUpload) {
                    imageUpload.value = "";
                }

            } catch (error) {

                console.error("Complaint submission error:", error);

                setMessage(
                    submissionResult,
                    "Submission failed: " + error.message,
                    "error"
                );

            } finally {

                if (submitButton) {
                    submitButton.disabled = false;
                    submitButton.innerHTML =
                        'Submit Complaint <span aria-hidden="true">➤</span>';
                }
            }
        });
    }


    // =====================================
    // COMPLAINT TRACKING
    // =====================================

    if (trackForm) {

        trackForm.addEventListener("submit", async (event) => {

            event.preventDefault();

            const complaintId =
                complaintIdInput?.value.trim().toUpperCase() || "";

            if (!complaintId) {
                setMessage(
                    trackingResult,
                    "Please enter your complaint ID.",
                    "error"
                );
                complaintIdInput?.focus();
                return;
            }

            if (trackButton) {
                trackButton.disabled = true;
                trackButton.textContent = "Checking...";
            }

            trackingResult?.replaceChildren();

            setMessage(
                trackingResult,
                "Checking your complaint..."
            );

            try {

                const response = await fetch(
                    `/api/track/${encodeURIComponent(complaintId)}`,
                    {
                        method: "GET",
                        headers: {
                            "Accept": "application/json"
                        },
                        cache: "no-store"
                    }
                );

                const result = await readJsonResponse(response);

                if (!result.success || !result.complaint) {
                    throw new Error(
                        result.message || "Complaint not found."
                    );
                }

                const complaint = result.complaint;

                const resultCard = document.createElement("div");
                resultCard.className = "tracking-card";

                const heading = document.createElement("h3");
                heading.textContent = "Complaint Details";

                const id = document.createElement("p");
                id.textContent =
                    "Complaint ID: " + complaint.complaint_id;

                const category = document.createElement("p");
                category.textContent =
                    "Category: " + complaint.category;

                const description = document.createElement("p");
                description.textContent =
                    "Description: " + complaint.description;

                const statusContainer = document.createElement("p");
                statusContainer.append("Status: ");

                const statusBadge = document.createElement("span");
                const safeStatus = String(complaint.status || "")
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-");

                statusBadge.className =
                    "status-badge status-" + safeStatus;

                statusBadge.textContent =
                    complaint.status || "Unknown";

                statusContainer.appendChild(statusBadge);

                resultCard.append(
                    heading,
                    id,
                    category,
                    description,
                    statusContainer
                );

                // The Flask tracking API currently returns the image filename.
                if (complaint.image) {

                    const image = document.createElement("img");

                    image.src = complaint.image.startsWith("/")
                        ? complaint.image
                        : `/uploads/${encodeURIComponent(complaint.image)}`;

                    image.alt = "Uploaded complaint photograph";
                    image.loading = "lazy";
                    image.style.maxWidth = "220px";
                    image.style.display = "block";
                    image.style.marginTop = "14px";
                    image.style.borderRadius = "10px";

                    resultCard.appendChild(image);
                }

                trackingResult.replaceChildren(resultCard);

            } catch (error) {

                console.error("Complaint tracking error:", error);

                setMessage(
                    trackingResult,
                    error.message,
                    "error"
                );

            } finally {

                if (trackButton) {
                    trackButton.disabled = false;
                    trackButton.innerHTML =
                        "⌕ &nbsp; Track Complaint";
                }
            }
        });
    }


    // =====================================
    // INITIAL PAGE STATE
    // =====================================

    clearCategorySelection();

    console.log("VAANI homepage JavaScript initialized successfully.");

});
