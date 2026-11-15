#!/bin/bash

GJF_VERSION=2.0.0

if [ ! -f "tools/google-java-format.jar" ]; then
	echo "Downloading google-java-format $GJF_VERSION..."
	mkdir -p tools
	curl -fsSL -o tools/google-java-format.jar "https://github.com/google/google-java-format/releases/download/v$GJF_VERSION/google-java-format-$GJF_VERSION-all-deps.jar"
else
	echo "google-java-format already exists"
fi

if [ ! -f "bench-large-single-file/data/JavacParser.java" ]; then
	echo "Downloading javac JavacParser.java..."
	mkdir -p bench-large-single-file/data
	curl -fsSL -o bench-large-single-file/data/JavacParser.java https://raw.githubusercontent.com/openjdk/jdk/refs/tags/jdk-25-ga/src/jdk.compiler/share/classes/com/sun/tools/javac/parser/JavacParser.java
	cp bench-large-single-file/data/JavacParser.java bench-large-single-file/data/JavacParser.java.bak
else
	echo "JavacParser.java already exists"
fi

if [ ! -d "bench-repository/data" ]; then
	echo "Cloning Guava repository..."
	git clone --depth=1 --branch v33.8.0 https://github.com/google/guava.git bench-repository/data
else
	echo "Guava repository already exists"
fi

for tool in robusta java hyperfine; do
	if command -v "$tool" &> /dev/null; then
		echo "$tool is installed"
	else
		echo ""
		echo "$tool is not installed!"
		case "$tool" in
			robusta) echo "Put a release build of robusta on PATH: cargo build --release --bin robusta" ;;
			java) echo "google-java-format needs a JDK 21 or later on PATH" ;;
			hyperfine) echo "Install hyperfine 2.0 or later: https://github.com/sharkdp/hyperfine" ;;
		esac
	fi
done

echo ""
echo "Setup complete! Run 'node bench-all.mjs' to start benchmarking."
